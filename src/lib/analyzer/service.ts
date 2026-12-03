/** Request handling shared by the REST API and the MCP endpoint: auth, rate limits, input checks. */
import { z } from "zod";
import { AnalysisError, analyzeRepo, analyzeWebsite, type AnalysisReport } from "@/lib/analyzer";

export interface AnalyzeInput {
  repo?: string;
  url?: string;
  checkDependencies?: boolean;
}

const WINDOW_MS = 60_000;
const LIMIT = Number(process.env.FRANKENSTACK_RATE_LIMIT ?? 10);
const hits = new Map<string, number[]>();

export function clientId(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

/** Per-instance sliding window. On serverless this is a best-effort guard; put a shared limiter in front for real traffic. */
export function checkRate(id: string): number | null {
  const now = Date.now();
  const recent = (hits.get(id) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) return Math.ceil((WINDOW_MS - (now - (recent[0] ?? now))) / 1000);
  recent.push(now);
  hits.set(id, recent);
  if (hits.size > 10_000) hits.clear();
  return null;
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
  .strictObject({ repo: target, url: target, checkDependencies: z.boolean().optional() })
  .refine((v) => Boolean(v.repo || v.url), { message: "Provide `repo` (GitHub owner/repo or URL), `url` (live website), or both." });

export function parseInput(raw: unknown): AnalyzeInput {
  const parsed = analyzeInputSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? `\`${issue.path.join(".")}\`: ` : "";
    throw new AnalysisError(issue?.code === "unrecognized_keys" ? `Unknown field(s): ${issue.keys.join(", ")}. Allowed: repo, url, checkDependencies.` : `${where}${issue?.message ?? "Invalid request body."}`);
  }
  const { repo, url, checkDependencies } = parsed.data;
  return { repo, url, checkDependencies };
}

export interface AnalyzeResult {
  repo?: AnalysisReport;
  website?: AnalysisReport;
  errors: Array<{ target: string; error: string }>;
}

export async function runAnalysis(input: AnalyzeInput, githubToken?: string): Promise<AnalyzeResult> {
  const result: AnalyzeResult = { errors: [] };
  const jobs: Array<Promise<void>> = [];
  if (input.repo) jobs.push(analyzeRepo(input.repo, { githubToken, checkDependencies: input.checkDependencies }).then((r) => void (result.repo = r)).catch((e: unknown) => void result.errors.push({ target: input.repo!, error: errorMessage(e) })));
  if (input.url) jobs.push(analyzeWebsite(input.url).then((r) => void (result.website = r)).catch((e: unknown) => void result.errors.push({ target: input.url!, error: errorMessage(e) })));
  await Promise.all(jobs);
  return result;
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
