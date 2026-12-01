/**
 * Optional BYOK prompt enhancement.
 *
 * The browser sends the user's own API key in the `x-byok-key` header for a
 * single request. The key is never stored, logged or echoed. The LLM response
 * is parsed by `parseSynthesisHints`, which drops anything that is not a
 * well-formed entity hint. Any failure returns `{ hints: null }` so the client
 * falls back to the deterministic synthesizer.
 */
import { NextResponse, type NextRequest } from "next/server";
import { buildHintPrompt, parseSynthesisHints, type SynthesisHints } from "@/lib/engines/synthesizer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Provider = "openai" | "anthropic";

const DEFAULT_MODELS: Record<Provider, string> = {
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
};

const MODEL_RE = /^[A-Za-z0-9._:-]{1,80}$/;

function fail(reason: string, status = 200) {
  return NextResponse.json({ hints: null, reason }, { status, headers: { "Cache-Control": "no-store" } });
}

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function callOpenAI(key: string, model: string, prompt: string): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 900,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`provider status ${res.status}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content ?? "";
}

async function callAnthropic(key: string, model: string, prompt: string): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 900, temperature: 0.2, messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`provider status ${res.status}`);
  const data = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
  return data.content?.find((c) => c.type === "text")?.text ?? "";
}

export async function POST(req: NextRequest) {
  const key = req.headers.get("x-byok-key")?.trim() ?? "";
  if (!key) return fail("no-key");
  if (key.length > 300 || /\s/.test(key)) return fail("invalid-key", 400);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("malformed-body", 400);
  }
  const { prompt, provider, model } = (body ?? {}) as Record<string, unknown>;
  if (typeof prompt !== "string" || prompt.trim().length < 3 || prompt.length > 2000) return fail("invalid-prompt", 400);
  const p: Provider = provider === "anthropic" ? "anthropic" : "openai";
  const m = typeof model === "string" && MODEL_RE.test(model) ? model : DEFAULT_MODELS[p];

  try {
    const text = p === "anthropic" ? await callAnthropic(key, m, buildHintPrompt(prompt)) : await callOpenAI(key, m, buildHintPrompt(prompt));
    const hints: SynthesisHints | null = parseSynthesisHints(extractJson(text));
    if (!hints) return fail("unparseable-response");
    return NextResponse.json({ hints, provider: p, model: m }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "timeout" : error instanceof Error ? error.message.slice(0, 80) : "provider-error";
    return fail(reason);
  }
}
