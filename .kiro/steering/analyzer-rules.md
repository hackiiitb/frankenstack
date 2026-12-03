---
inclusion: fileMatch
fileMatchPattern: ["src/lib/analyzer/**/*.ts", "scripts/benchmark.ts", "scripts/audit.ts"]
---

# Writing analyzer rules

A rule is only worth shipping if a developer can act on it in under a minute.

1. Every finding needs: `rule` id, `severity`, `category`, `confidence`, `location` (+ `line` when
   known), `evidence` (secrets masked with `mask()`), a plain-English `explanation`, a concrete `fix`,
   and a `reference` (CWE or OWASP id) when one exists.
2. Use `confidence: "low"` when the rule cannot see the whole picture (e.g. auth that may live in
   app-level middleware). The agent brief tells agents to verify low-confidence items first.
3. Before merging a new or changed rule, run:
   - `npx tsx scripts/benchmark.ts` – no new false positives on `clean-*` seeds, recall not lower.
   - `npx tsx scripts/audit.ts . --no-deps` – FrankenStack must still audit itself clean.
   - The rule against at least one mature, well-maintained repo to check for noise.
4. Never let a rule fire on its own definition: skip matches inside regex literals and, for
   code-only rules, inside string literals (`codeOnly: true`).
5. Confirmed false positives are silenced in the scanned code with
   `// frankenstack-ignore <rule-id>: <reason>`. A reason is mandatory and the report lists it.
6. All network access goes through `safeFetch` in `netguard.ts`. Never call `fetch` on a
   user-supplied URL directly.
