# Design: Existing-App Analyzer

## Architecture

```mermaid
sequenceDiagram
  participant Agent as AI agent (Kiro, Claude Code, Cursor)
  participant MCP as /api/mcp or /api/v1/analyze
  participant Svc as service.ts (zod, rate limit, logging)
  participant Repo as repoSource.ts
  participant Net as netguard.ts (safeFetch)
  participant Rules as repoRules.ts / siteRules.ts / deps.ts
  Agent->>MCP: tools/call analyze_saas {repo, url}
  MCP->>Svc: parseInput (strict zod) + checkRate
  par repo
    Svc->>Repo: loadRepo
    Repo->>Net: GitHub zipball (40 MB cap)
    Repo-->>Svc: text files (streamed, byte-capped)
    Svc->>Rules: REPO_RULES + OSV lookup
  and site
    Svc->>Net: page, http:// variant, source map HEAD, security.txt
    Svc->>Rules: SITE_RULES
  end
  Svc-->>MCP: reports + combined Markdown brief
  MCP-->>Agent: content[text] + structuredContent
```

## Key decisions

- **Deterministic rules, not an LLM.** The same commit always yields the same findings, so agents can
  re-run after fixing and see progress.
- **SSRF guard at connect time.** `guardedLookup` validates every resolved address inside the socket
  `lookup`, which closes the DNS-rebinding gap between "check" and "connect". Redirects are followed
  manually and re-validated.
- **Zip-bomb guard.** Entries are skipped by declared size, then decompressed as a stream that aborts
  past the per-file and total budgets, so lying headers cannot exhaust memory.
- **Stateless MCP.** JSON responses only (no SSE), which fits serverless functions. `GET` returns 405.
- **Shared rate limit.** Upstash Redis REST when `UPSTASH_REDIS_REST_URL`/`KV_REST_API_URL` is set,
  per-instance sliding window otherwise. `/api/health` reports which mode is active.
- **Suppressions are visible.** `frankenstack-ignore` needs a reason and is listed under "Not checked".

## Data model

`AnalysisReport { kind, target, score, verdict, categories[], findings[], limitations[], agentBrief }`
and `Finding { rule, severity, category, confidence, location, line?, evidence?, explanation, fix,
reference? }` (`src/lib/analyzer/types.ts`).

## Error handling

Each target is analyzed independently: one failure becomes an entry in `errors[]` and the other report
is still returned. Error messages never include tokens or file contents.

## Testing strategy

- `scripts/benchmark.ts`: cr0hn/vulnerable-node `sast/seeds` ground truth, scored with that repo's own
  file-level method plus a strict exact-CWE check, and a held-out check on the shop code.
- `scripts/zip-bomb.ts`: honest and lying-header bombs stay within a few MB of memory.
- `scripts/audit.ts .`: FrankenStack must audit itself with 0 actionable findings.
- MCP verified with the official MCP Inspector CLI; `scripts/e2e/analyze.mjs` drives the UI.
