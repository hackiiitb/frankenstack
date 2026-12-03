/**
 * POST /api/v1/analyze  { "repo": "owner/repo", "url": "https://app.example.com" }
 * Returns JSON reports, or the Markdown agent brief with `Accept: text/markdown` or `?format=markdown`.
 * Private repos: send a read-only GitHub token in `X-GitHub-Token` (used once, never stored or logged).
 */
import { NextResponse, type NextRequest } from "next/server";
import { checkApiKey, checkRate, clientId, combinedBrief, errorMessage, parseInput, runAnalysis } from "@/lib/analyzer/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  return NextResponse.json(
    {
      endpoint: "POST /api/v1/analyze",
      body: { repo: "owner/repo or https://github.com/owner/repo[/tree/branch]", url: "https://your-app.com", checkDependencies: "boolean, default true" },
      headers: { "X-GitHub-Token": "optional, for private repos (read-only scope)", Authorization: "Bearer <key>, only when the server sets FRANKENSTACK_API_KEYS", Accept: "application/json (default) or text/markdown" },
      mcp: "POST /api/mcp (Streamable HTTP, tools: analyze_repository, analyze_website)",
    },
    { headers: NO_STORE },
  );
}

export async function POST(req: NextRequest) {
  if (!checkApiKey(req)) return NextResponse.json({ error: "Invalid or missing API key" }, { status: 401, headers: NO_STORE });
  const retry = await checkRate(clientId(req));
  if (retry !== null) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(retry) } });
  let input;
  try {
    input = parseInput(await req.json());
  } catch (e) {
    return NextResponse.json({ error: e instanceof SyntaxError ? "Body must be valid JSON." : errorMessage(e) }, { status: 400, headers: NO_STORE });
  }
  const token = req.headers.get("x-github-token")?.trim() || undefined;
  const result = await runAnalysis(input, token);
  const status = !result.repo && !result.website ? 422 : 200;
  const markdown = req.nextUrl.searchParams.get("format") === "markdown" || (req.headers.get("accept") ?? "").includes("text/markdown");
  if (markdown) return new Response(combinedBrief(result), { status, headers: { ...NO_STORE, "content-type": "text/markdown; charset=utf-8" } });
  return NextResponse.json(result, { status, headers: NO_STORE });
}
