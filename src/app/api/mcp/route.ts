/**
 * Remote MCP server (Streamable HTTP, stateless JSON responses).
 * Add to an MCP client as: { "url": "https://<host>/api/mcp" }
 * Optional headers: Authorization (when FRANKENSTACK_API_KEYS is set), X-GitHub-Token (private repos).
 */
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { computeReadiness } from "@/lib/engines/readiness";
import { checkApiKey, checkRate, clientId, combinedBrief, errorMessage, parseInput, runAnalysis } from "@/lib/analyzer/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER = { name: "frankenstack", title: "FrankenStack Production-Readiness Analyzer", version: "1.0.0" };

const INSTRUCTIONS =
  "FrankenStack runs deterministic security, API, database, dependency, DevOps and frontend checks on an existing SaaS. " +
  "Call analyze_repository with a GitHub repo, analyze_website with the live URL, analyze_saas for both, or import_blueprint to get the repo's reconstructed schema and routes. " +
  "Each result is a prioritized Markdown task list. Confirm each finding in the code before changing it; low-confidence items are leads.";

const TOOLS = [
  {
    name: "analyze_repository",
    title: "Analyze a GitHub repository",
    description: "Static analysis of a GitHub repo: committed secrets, unauthenticated or unvalidated API routes, missing RLS, SQL/NoSQL/command injection, LLM prompt injection, CORS, security headers, rate limiting, vulnerable npm dependencies (OSV), CI/Docker hygiene and accessibility basics. Returns findings with file:line and fixes.",
    inputSchema: {
      type: "object",
      properties: {
        repo: { type: "string", description: "owner/repo or https://github.com/owner/repo, optionally /tree/<branch>" },
        check_dependencies: { type: "boolean", description: "Query OSV.dev for known-vulnerable packages (default true)" },
      },
      required: ["repo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "analyze_website",
    title: "Analyze a live website",
    description: "Passive check of one public page (no login, no crawling, no attack traffic): HTTPS and redirects, HSTS, CSP, framing, cookies, CORS, version leaks, mixed content, public source maps, security.txt, basic accessibility and response size/time.",
    inputSchema: {
      type: "object",
      properties: { url: { type: "string", description: "https://your-app.com (public URL you are allowed to test)" } },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "import_blueprint",
    title: "Reconstruct a repo as a FrankenStack blueprint",
    description: "Reads a GitHub repo's SQL migrations, route handlers (Next.js and Express), .env.example keys, Dockerfile, CI and Terraform, and returns the reconstructed ProjectBlueprint (tables with RLS state, routes with auth/validation/rate-limit flags, env vars, stack, DevOps) plus its readiness score. Use it to reason about the app's real schema and routes, or to open it in the FrankenStack organs.",
    inputSchema: {
      type: "object",
      properties: { repo: { type: "string", description: "owner/repo or https://github.com/owner/repo" } },
      required: ["repo"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "analyze_saas",
    title: "Analyze repo and live site together",
    description: "Runs analyze_repository and analyze_website in parallel and returns one combined brief.",
    inputSchema: {
      type: "object",
      properties: { repo: { type: "string" }, url: { type: "string" }, check_dependencies: { type: "boolean" } },
      required: ["repo", "url"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
];

type Id = string | number | null;

/** JSON-RPC 2.0 envelope. Tool arguments are validated again by the analyzer's own schema. */
const rpcSchema = z.strictObject({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string().max(200), z.number(), z.null()]).optional(),
  method: z.string().min(1).max(100),
  params: z.record(z.string(), z.unknown()).optional(),
});
const bodySchema = z.union([rpcSchema, z.array(rpcSchema).min(1).max(10)]);
type RpcRequest = z.infer<typeof rpcSchema>;

const ok = (id: Id, result: unknown) => ({ jsonrpc: "2.0", id, result });
const fail = (id: Id, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

async function callTool(name: string, args: Record<string, unknown>, req: NextRequest) {
  const retry = await checkRate(clientId(req));
  if (retry !== null) return { isError: true, content: [{ type: "text", text: `Rate limit exceeded. Retry in ${retry} s.` }] };
  const known = ["repo", "url", "check_dependencies"];
  const extra = Object.keys(args).filter((k) => !known.includes(k));
  if (extra.length) return { isError: true, content: [{ type: "text", text: `Unknown argument(s): ${extra.join(", ")}.` }] };
  const map: Record<string, unknown> = args.check_dependencies === undefined ? {} : { checkDependencies: args.check_dependencies };
  if (name === "analyze_repository") map.repo = args.repo;
  else if (name === "analyze_website") map.url = args.url;
  else if (name === "analyze_saas") Object.assign(map, { repo: args.repo, url: args.url });
  else if (name === "import_blueprint") Object.assign(map, { repo: args.repo, importBlueprint: true, checkDependencies: false });
  else return null;
  try {
    const input = parseInput(map);
    const result = await runAnalysis(input, req.headers.get("x-github-token")?.trim() || undefined);
    if (name === "import_blueprint") {
      const bp = result.blueprint;
      if (!bp) return { isError: true, content: [{ type: "text", text: result.importError ?? result.errors[0]?.error ?? "Import failed." }] };
      const r = computeReadiness(bp);
      const s = bp.importSummary;
      const lines = [
        `# ${bp.name}: reconstructed blueprint`,
        "",
        `Readiness ${r.overall}/100 · ${r.verdict.toUpperCase()} · ${s?.tables ?? 0} tables, ${s?.routes ?? 0} routes, ${s?.envVars ?? 0} env vars from ${s?.sqlFiles ?? 0} SQL files`,
        "",
        "## Tables",
        ...bp.tables.map((t) => `- \`${t.name}\` (${t.columns.length} columns, ${t.sensitivity.toUpperCase()}, RLS ${t.rlsEnabled ? "on" : "OFF"}${t.tenantScoped ? ", tenant-scoped" : ""})`),
        "",
        "## Routes",
        ...bp.api.resources.map((x) => `- \`${x.methods.join("/")} ${x.path}\`${x.authMutations ? "" : " · no auth on writes"}${x.zodValidation ? "" : " · no body validation"}${x.rateLimited ? "" : " · no rate limit"}`),
        "",
        ...(r.blockers.length ? ["## Blockers", ...r.blockers.map((b) => `- ${b}`), ""] : []),
        ...(s?.skipped.length ? ["## Not imported", ...s.skipped.map((k) => `- ${k}`)] : []),
      ];
      return { isError: false, content: [{ type: "text", text: lines.join("\n") }], structuredContent: { blueprint: bp, readiness: { overall: r.overall, verdict: r.verdict, categories: r.categories.map((c) => ({ key: c.key, score: c.score })) } } };
    }
    const reports = [result.repo, result.website].filter((r): r is NonNullable<typeof r> => Boolean(r));
    return {
      isError: reports.length === 0,
      content: [{ type: "text", text: combinedBrief(result) }],
      structuredContent: {
        reports: reports.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "agentBrief"))),
        errors: result.errors,
      },
    };
  } catch (e) {
    return { isError: true, content: [{ type: "text", text: errorMessage(e) }] };
  }
}

async function handle(msg: RpcRequest, req: NextRequest): Promise<object | null> {
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;
  switch (msg.method) {
    case "initialize": {
      const asked = typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "";
      return ok(id, { protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0], capabilities: { tools: { listChanged: false } }, serverInfo: SERVER, instructions: INSTRUCTIONS });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: TOOLS });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      const result = await callTool(name, typeof args === "object" && args ? args : {}, req);
      return result ? ok(id, result) : fail(id, -32602, `Unknown tool: ${name}`);
    }
    default:
      return isNotification ? null : fail(id, -32601, `Method not found: ${msg.method}`);
  }
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.nextUrl.host) return NextResponse.json(fail(null, -32000, "Origin not allowed"), { status: 403 });
  if (!checkApiKey(req)) return NextResponse.json(fail(null, -32001, "Invalid or missing API key"), { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(fail(null, -32700, "Parse error"), { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json(fail(null, -32600, "Invalid Request"), { status: 400 });
  const batch = Array.isArray(parsed.data);
  const messages: RpcRequest[] = Array.isArray(parsed.data) ? parsed.data : [parsed.data];
  const replies = (await Promise.all(messages.map((m) => handle(m, req)))).filter((r): r is object => r !== null);
  if (replies.length === 0) return new Response(null, { status: 202 });
  return NextResponse.json(batch ? replies : replies[0], { headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  return new Response("This MCP server uses Streamable HTTP with JSON responses only; send JSON-RPC via POST.", { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
