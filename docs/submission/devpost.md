# FrankenStack — Devpost submission text

**Category:** Frankenstein
**Tagline:** Five developer tools stitched onto one living blueprint, plus an analyzer your AI agent can call over MCP.

- Live app: https://frankenstack-phi.vercel.app (no login, no API key)
- Code: https://github.com/hackiiitb/frankenstack (MIT)
- MCP server: `https://frankenstack-phi.vercel.app/api/mcp`
- Demo video: <YouTube link>

## Inspiration

Small teams ship SaaS without a security engineer or a platform engineer. The usual gaps — a table
with no row-level security, a payment route anyone can call, a migration that locks a 2-million-row
table, a staging database billing all weekend — get found after launch, by a customer or an attacker.
The tools that catch them exist, but as five separate products that never talk to each other.

## What it does

**Build mode.** Describe a SaaS idea. FrankenStack stitches one `ProjectBlueprint` that five organs
share:

1. **Design Studio** — design tokens with real WCAG 2.1 contrast math, auto-fix, and a live preview
   of the app in its own colours.
2. **API Architect** — an architecture flow with live health badges, and generated Next.js routes,
   Zod schemas, auth, RBAC and rate-limit middleware that regenerate as you flip switches.
3. **DB Time-Traveler** — schema cards with per-table RLS, generated SQL and policies, and a
   migration dry-run against a simulated production snapshot that reports lock risk, affected rows
   and a zero-downtime rewrite.
4. **Security Immune System** — eight deterministic checks, one-click auto-patch with a diff preview,
   and a SHA-256 chained audit log that pinpoints a tampered entry.
5. **DevOps & FinOps** — a weighted 0–100 readiness score with a Go/No-Go brief, Dockerfile, CI and
   Terraform with a budget alarm and idle-resource guard, and a cost calculator.

Fix something in one organ and every other organ reacts: the sidebar flashes the scores the fix
reached. Export downloads a real Next.js starter; all seven stack variants install, lint, test and
build.

**Analyze mode.** Already built your app? Point FrankenStack at the GitHub repo and/or live URL. It
returns findings with file and line, masked evidence, a plain-English reason and a fix, as a task
list written for an AI coding agent. The same checks run as an MCP server (`analyze_repository`,
`analyze_website`, `analyze_saas`, `import_blueprint`) and a REST API, and ship as an installable Kiro
Power.

**The two halves are stitched.** One click, *Open in the organs*, reconstructs the analyzed repo as a
blueprint: tables from its SQL migrations (with their real RLS state), routes from its Next.js or
Express handlers (with auth, validation and rate-limit flags from the findings), env keys from
`.env.example` (never values), and its Docker, CI and Terraform setup. All five organs then work on
the real app. Importing cr0hn/vulnerable-node gives 6 tables with RLS off and 31 routes at 58/100;
auto-patch takes it to 90.

**On every pull request.** `uses: hackiiitb/frankenstack@main` reviews the PR on the runner (code never
leaves it), keeps one comment updated with line links and the agent brief, and fails the check at the
severity you choose. See it on a real PR: https://github.com/hackiiitb/frankenstack/pull/1

## How we built it with Kiro

- **Agent chat in phases**: engines, shared state, then each organ, with each phase verified by real
  runs (strict type checks, a headless-browser walkthrough, building every exported starter) before
  the next began.
- **Specs** (`.kiro/specs/`). The first two (stitched blueprint, analyzer) were written after the code to
  pin down what it must keep doing. The last two features were built spec-first: `import-existing-app`
  and `pr-review-action` each have their spec committed before any code, then one commit per task. Both
  task lists record what real runs changed (Express support after the first real import found no
  routes; naming skipped files after the first real PR said "no findings" without saying why).
- **Steering** (`.kiro/steering/`): product rules, tech conventions and a definition of done
  (always included); a design-system file that only loads for UI files and pulls in `DESIGN.md`; and
  analyzer-rule standards that only load for analyzer files.
- **Hooks** (`.kiro/hooks/frankenstack-guards.json`): after every agent edit, FrankenStack audits the
  file the agent just changed; analyzer edits re-run the public benchmark; engine edits re-run the
  test suite; UI edits trigger a design-system review prompt; and the agent cannot stop until
  typecheck and lint pass. A PreToolUse hook blocks the agent's `git push` (exit code 2) while the
  self-audit has high or critical findings. The project is guarded by itself.
- **MCP**: FrankenStack is an MCP server, verified with the official MCP Inspector, and Kiro calls it
  on its own repo.
- **Powers**: `power/frankenstack/` packages the MCP server, instructions and steering for fixing
  findings as a Kiro Power anyone can install from the repo URL.

## Measured, not claimed

`scripts/benchmark.ts` runs the analyzer against cr0hn/vulnerable-node's public SAST ground truth
and scores it with that repo's own method:

| Tool | Seeded bugs found | False alarms |
| --- | --- | --- |
| FrankenStack | 12 / 12 | 0 |
| semgrep 1.176.1 (`p/default`) | 10 / 12 | 1 |
| njsscan 1.0.0 | 6 / 12 | 1 |

Some rules were written after studying those seeds, so we also report a held-out check on the same
project's real shop code: 11 of 12 documented vulnerabilities have a finding in their file. The
semgrep and njsscan rows are the benchmark authors' published baselines.

## Challenges

- **An analyzer that fetches user URLs is an SSRF tool.** Every connection validates the resolved IP
  inside the socket `lookup`, so DNS rebinding cannot slip past the check; redirects are re-checked.
- **Zip bombs.** A 285 KB archive that inflates to 300 MB, including one whose headers lie about the
  size, is streamed with a byte budget and stays flat in memory (tested in CI).
- **False positives.** Running FrankenStack on itself found three, including the scanner matching its
  own rule table. Each became a rule fix or a documented `frankenstack-ignore` with a reason.

## What we learned

Running FrankenStack's audit against the agent's own changes caught real problems (three false
positives in the scanner, a toast that covered buttons, a lockfile vulnerability), so we turned those
manual checks into hooks that now run after every agent edit. Steering scoped by file pattern kept the design rules out of backend
work and the analyzer rules out of UI work.

## What's next

Taint tracking across files, Python and Go rule packs, OAuth for the MCP server, and a GitHub Action
that posts the agent brief on pull requests.

## Built with

Next.js 15, React 19, TypeScript, Tailwind CSS, Zod, JSZip, Web Crypto, OSV.dev, Vercel, Kiro
(specs, steering, hooks, MCP, Powers), headless Chrome (puppeteer-core) for tests and the demo video.

## Disclosure of third-party work

Frameworks and libraries listed above. Visual direction was guided by the public design guidance in
pbakaus/impeccable and Leonxlnx/taste-skill (read as reference; none of their code is included).
Benchmark data comes from cr0hn/vulnerable-node. All project code was written during the Submission
Period.
