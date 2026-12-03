/** Request handling shared by the REST API and the MCP endpoint: auth, rate limits, input checks. */
import { z } from "zod";
import { AnalysisError, analyzeAndImport, analyzeRepo, analyzeWebsite, type AnalysisReport } from "@/lib/analyzer";
import type { ProjectBlueprint } from "@/types/blueprint";

export interface AnalyzeInput {
  repo?: string;
  url?: string;
  checkDependencies?: boolean;
  /** Also reconstruct the repo as a ProjectBlueprint for the five organs. */
  importBlueprint?: boolean;
}

const WINDOW_MS = 60_000;
const LIMIT = Number(process.env.FRANKENSTACK_RATE_LIMIT ?? 10);
const hits = new Map<string, number[]>();

export function clientId(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

/** Per-instance sliding window, used when no shared store is configured or it is unreachable. */
function checkRateLocal(id: string): number | null {
  const now = Date.now();
  const recent = (hits.get(id) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) return Math.ceil((WINDOW_MS - (now - (recent[0] ?? now))) / 1000);
  recent.push(now);
  hits.set(id, recent);
  if (hits.size > 10_000) hits.clear();
  return null;
}

/**
 * Rate limit shared by every serverless instance, through Upstash Redis REST
 * (UPSTASH_REDIS_REST_URL/TOKEN, or Vercel's KV_REST_API_URL/TOKEN). Fixed
 * one-minute windows. Falls back to the per-instance limiter if the store fails.
 */
export async function checkRate(id: string): Promise<number | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) return checkRateLocal(id);
  const window = Math.floor(Date.now() / WINDOW_MS);
  const key = `fs:rl:${window}:${id.slice(0, 80)}`;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify([["INCR", key], ["EXPIRE", key, "120"]]),
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`store ${res.status}`);
    const [incr] = (await res.json()) as Array<{ result?: number }>;
    const count = Number(incr?.result ?? 0);
    return count > LIMIT ? Math.ceil(((window + 1) * WINDOW_MS - Date.now()) / 1000) : null;
  } catch {
    return checkRateLocal(id);
  }
}

export function rateLimitMode(): "shared" | "per-instance" {
  return (process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL) ? "shared" : "per-instance";
}

/** When FRANKENSTACK_API_KEYS is set, every call needs `Authorization: Bearer <key>`. */
export function checkApiKey(req: Request): boolean {
  const keys = (process.env.FRANKENSTACK_API_KEYS ?? "").split(",").map((k) => k.trim()).filter(Boolean);
  if (keys.length === 0) return true;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  return keys.some((k) => k.length === got.length && timingSafeEqual(k, got));
}

function timingSafeEqual(a: string, b: string): boolean {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const target = z.string().trim().min(1).max(500).optional().or(z.literal("").transform(() => undefined));

/** Request body for both the REST API and MCP tools. Unknown fields are rejected. */
export const analyzeInputSchema = z
  .strictObject({ repo: target, url: target, checkDependencies: z.boolean().optional(), importBlueprint: z.boolean().optional() })
  .refine((v) => Boolean(v.repo || v.url), { message: "Provide `repo` (GitHub owner/repo or URL), `url` (live website), or both." });

export function parseInput(raw: unknown): AnalyzeInput {
  const parsed = analyzeInputSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? `\`${issue.path.join(".")}\`: ` : "";
    throw new AnalysisError(issue?.code === "unrecognized_keys" ? `Unknown field(s): ${issue.keys.join(", ")}. Allowed: repo, url, checkDependencies, importBlueprint.` : `${where}${issue?.message ?? "Invalid request body."}`);
  }
  const { repo, url, checkDependencies, importBlueprint } = parsed.data;
  return { repo, url, checkDependencies, importBlueprint };
}

export interface AnalyzeResult {
  repo?: AnalysisReport;
  website?: AnalysisReport;
  blueprint?: ProjectBlueprint;
  importError?: string;
  errors: Array<{ target: string; error: string }>;
}

export async function runAnalysis(input: AnalyzeInput, githubToken?: string): Promise<AnalyzeResult> {
  const result: AnalyzeResult = { errors: [] };
  const jobs: Array<Promise<void>> = [];
  if (input.repo && input.importBlueprint) {
    jobs.push(
      analyzeAndImport(input.repo, { githubToken, checkDependencies: input.checkDependencies })
        .then(({ report, blueprint }) => {
          result.repo = report;
          result.blueprint = blueprint;
        })
        .catch(async (e: unknown) => {
          // The import can fail on its own (nothing importable); still return the analysis.
          result.importError = errorMessage(e);
          await analyzeRepo(input.repo!, { githubToken, checkDependencies: input.checkDependencies }).then((r) => void (result.repo = r)).catch((err: unknown) => void result.errors.push({ target: input.repo!, error: errorMessage(err) }));
        }),
    );
  } else if (input.repo) jobs.push(analyzeRepo(input.repo, { githubToken, checkDependencies: input.checkDependencies }).then((r) => void (result.repo = r)).catch((e: unknown) => void result.errors.push({ target: input.repo!, error: errorMessage(e) })));
  if (input.url) jobs.push(analyzeWebsite(input.url).then((r) => void (result.website = r)).catch((e: unknown) => void result.errors.push({ target: input.url!, error: errorMessage(e) })));
  const t0 = Date.now();
  await Promise.all(jobs);
  // One structured line per analysis for Vercel logs. Never log tokens or file contents.
  console.info(JSON.stringify({
    event: "analysis",
    repo: input.repo ? input.repo.slice(0, 120) : undefined,
    host: input.url ? safeHost(input.url) : undefined,
    privateRepo: Boolean(githubToken),
    ms: Date.now() - t0,
    repoScore: result.repo?.score,
    siteScore: result.website?.score,
    findings: (result.repo?.findings.length ?? 0) + (result.website?.findings.length ?? 0),
    errors: result.errors.map((e) => e.error.slice(0, 120)),
  }));
  return result;
}

function safeHost(raw: string): string {
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).host;
  } catch {
    return "invalid";
  }
}

export function errorMessage(e: unknown): string {
  if (e instanceof AnalysisError) return e.message;
  const code = (e as NodeJS.ErrnoException)?.code;
  if (code === "ENOTFOUND") return "Host not found (DNS lookup failed).";
  if (code === "ECONNREFUSED") return "Connection refused.";
  return e instanceof Error ? e.message.slice(0, 200) : "Analysis failed.";
}

export function combinedBrief(r: AnalyzeResult): string {
  const parts = [r.repo?.agentBrief, r.website?.agentBrief].filter(Boolean) as string[];
  for (const e of r.errors) parts.push(`# Could not analyze ${e.target}\n\n${e.error}\n`);
  return parts.join("\n\n---\n\n");
}
