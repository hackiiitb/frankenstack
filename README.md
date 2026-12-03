# FrankenStack

**Kiroween 2026 · Frankenstein category.** Five developer tools stitched onto one living blueprint,
plus an analyzer your AI agent can call over MCP.

- **Live app (no login, no key):** https://frankenstack-phi.vercel.app
- **MCP server:** `https://frankenstack-phi.vercel.app/api/mcp`
- **License:** MIT

## Try it in 90 seconds

1. Open the app. InvoiceFlow loads at **34/100, NO-GO**.
2. **Security Immune** → *Preview diff* on any finding → **Auto-Patch All**. Watch the sidebar flash every organ the fix reached.
3. Same page → **Verify Chain** → **Simulate Tamper** → **Verify Chain**: it names the exact tampered entry.
4. **DB Time-Traveler** → *Add NOT NULL column without default* (Downtime Risk) → switch pending migrations to **Zero-downtime**.
5. **DevOps & FinOps** → turn on the budget alarm, idle guard and CI checks → **GO, 100/100** → **Download production starter**.
6. **Analyze existing app** → type `cr0hn/vulnerable-node` → **Analyze app** → **Open in the organs**. Its real tables and routes are now in every organ: dry-run migrations on its schema, auto-patch its RLS gaps.

## Review every pull request

```yaml
# .github/workflows/frankenstack.yml
on: pull_request
permissions: { contents: read, pull-requests: write }
jobs:
  review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: hackiiitb/frankenstack@main
        with: { fail-on: high }   # critical | high | medium | low | never
```

The analysis runs on the runner; your code is never sent anywhere. One comment per PR, updated in place, with line links and the agent brief. See it on a real PR: [#1](https://github.com/hackiiitb/frankenstack/pull/1).

## Accuracy

| Tool | Seeded bugs found (cr0hn/vulnerable-node `sast/seeds`) | False alarms |
| --- | --- | --- |
| FrankenStack | 12 / 12 | 0 |
| semgrep 1.176.1 (`p/default`) | 10 / 12 | 1 |
| njsscan 1.0.0 | 6 / 12 | 1 |

Held out (the same project's shop code, never tuned on): 11 of 12 documented vulnerabilities have a finding in their file. Reproduce: `npx tsx scripts/benchmark.ts`.

## How Kiro is used

| Feature | Where | What it does |
| --- | --- | --- |
| Specs | `.kiro/specs/stitched-blueprint`, `.kiro/specs/existing-app-analyzer` | EARS requirements, design, task lists |
| Steering | `.kiro/steering/` | Product rules and definition of done (always); design system for UI files; rule-writing standards for analyzer files |
| Hooks | `.kiro/hooks/frankenstack-guards.json` | Self-audit of each file the agent edits, benchmark on rule edits, tests on engine edits, design review on UI edits, **blocks `git push` while the audit has high/critical findings** (PreToolUse, exit 2), typecheck + lint before the agent stops |
| Spec-driven history | `git log -- .kiro/specs/import-existing-app .kiro/specs/pr-review-action` | Each feature's spec was committed before its code, then one commit per task |
| MCP | `/api/mcp` | FrankenStack is an MCP server your agent calls |
| Powers | `power/frankenstack/` | Install from this repo URL: Powers panel → Add Custom Power → Import from repository URL |

To use the MCP server in this workspace, create `.kiro/settings/mcp.json`:

```json
{ "mcpServers": { "frankenstack": { "url": "https://frankenstack-phi.vercel.app/api/mcp", "autoApprove": ["analyze_repository", "analyze_website", "analyze_saas"] } } }
```

---


A SaaS builder and production-readiness workbench that stitches five developer tools onto one shared `ProjectBlueprint`:

| Organ | What it does |
| --- | --- |
| Idea Workbench | Prompt + stack → deterministic blueprint. Presets: InvoiceFlow, CareVault, SupportPilot |
| 1 · Design Studio | Design tokens, WCAG 2.1 contrast math with auto-fix, live mini-app preview, Tailwind/CSS export |
| 2 · API Architect | Architecture flow with live health badges, generated App Router routes + Zod + auth/RBAC/rate-limit middleware |
| 3 · DB Time-Traveler | Schema cards with per-table RLS, SQL DDL + RLS policies, migration dry-run simulator with zero-downtime rewrites |
| 4 · Security Immune | 8 deterministic checks, Auto-Patch with diff preview, SHA-256 chained audit log with Verify / Simulate Tamper |
| 5 · DevOps & FinOps | Weighted 0–100 readiness + Go/No-Go brief, Dockerfile, CI, Terraform with budget alarm and idle guard, `.zip` export |

Everything runs in the browser with no API keys, database or external services. The optional BYOK key (header ⚙ BYOK) only adds LLM entity hints to **Stitch Blueprint**, and the app falls back to the deterministic synthesizer if the call fails.

## Analyze an existing app (MCP and REST)

Open **Analyze existing app** in the sidebar, or let your AI agent call it directly. It reads a GitHub repo (public, or private with a read-only token) and/or makes one passive visit to a live URL, then returns findings with file:line, fixes and a Markdown task list for the agent.

| Client | Setup |
| --- | --- |
| Kiro | `.kiro/settings/mcp.json`: `{"mcpServers":{"frankenstack":{"url":"https://<host>/api/mcp"}}}` |
| Claude Code | `claude mcp add --transport http frankenstack https://<host>/api/mcp` |
| Cursor | `~/.cursor/mcp.json` with the same `url` entry |
| REST | `POST /api/v1/analyze` with `{"repo":"owner/repo","url":"https://app.com"}`; add `?format=markdown` for the brief |

MCP tools: `analyze_repository`, `analyze_website`, `analyze_saas`. Private repos: send `X-GitHub-Token`. Set `FRANKENSTACK_API_KEYS` (comma-separated) on the server to require `Authorization: Bearer <key>`; `FRANKENSTACK_RATE_LIMIT` sets requests per minute per IP (default 10).

Checks: committed secrets and `.env` files, unauthenticated or unvalidated API routes, missing rate limits, CORS wildcards, security headers, Supabase/Postgres RLS, SQL/NoSQL/command injection, open redirects, unsafe HTML, LLM prompt injection, vulnerable npm packages (OSV.dev), CI/Docker/TypeScript hygiene, and basic accessibility. Website checks: HTTPS and redirects, HSTS, CSP, framing, cookies, CORS, version leaks, mixed content, public source maps, security.txt. Outbound requests refuse private and cloud-metadata addresses. These are static rules: they find common problems, not every bug.

## Run locally (macOS)

Requires Node.js 18.18+ (`node -v`).

```bash
cd ~/KIRO
npm install
npm run dev          # http://localhost:3000
```

Production build check:

```bash
npm run typecheck
npm run lint
npm run build
npm start            # serves the production build on http://localhost:3000
```

Engine regression checks (no browser needed):

```bash
npx tsx scripts/smoke.ts     # presets, scoring, patches, zip contents, audit chain
npx tsx scripts/syntax.ts    # every generated starter file parses
npx tsx scripts/export-starters.ts /tmp/fs-starters   # write starters to disk (then npm install && npm run build in each)
npx tsx scripts/export-terraform.ts /tmp/fs-tf         # write main.tf variants (then terraform init -backend=false && terraform validate)
```

Every exported starter variant has been verified to pass `tsc`, ESLint (zero warnings), its vitest suite and `next build`. Every generated `main.tf` passes `terraform fmt -check` and `terraform validate`.

Browser checks (uses your installed Google Chrome; start the app with `npm start -- -p 3123` first):

```bash
node scripts/e2e/flow.mjs      # NO-GO → GO through every organ, audit tamper check, zip export
node scripts/e2e/mobile.mjs    # every organ fits a 390px phone screen
node scripts/e2e/shots.mjs     # screenshots of every organ to /tmp/frankenstack-shots
```

The visual system is documented in [DESIGN.md](DESIGN.md).

## Deploy to Vercel

Pushes to `main` on GitHub (hackiiitb/frankenstack) deploy to production automatically. The CLI steps below also work.

No environment variables are required.

```bash
npm i -g vercel
vercel login
vercel            # preview deployment; accept the detected Next.js settings
vercel --prod     # production deployment
```

Or push the folder to GitHub and import it at https://vercel.com/new. The framework preset is detected as Next.js, and the defaults work unchanged.

## Demo script (3 minutes)

1. **Idea Workbench** → InvoiceFlow is loaded at **34/100, NO-GO**.
2. **Security** → open *Preview diff* on a finding, then **Auto-Patch All** (≈ +40).
3. **Security** → **Verify Chain** (intact) → **Simulate Tamper** → **Verify Chain** flags the exact entry → **Restore**.
4. **DB Time-Traveler** → *Add NOT NULL column without default* shows **Downtime Risk** → switch the pending migrations to **Zero-downtime**.
5. **Design** → **Auto-fix contrast**. **API** → **Enable RBAC**.
6. **DevOps & FinOps** → enable Budget alarm, Idle-resource guard, Non-root user, and CI typecheck/tests/security → **GO, 100/100** → **Download production starter**.

**Reset Sandbox** in the header restores the starting state.
