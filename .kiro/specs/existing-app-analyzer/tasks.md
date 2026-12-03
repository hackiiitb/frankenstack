# Implementation Plan: Existing-App Analyzer

- [x] 1. Hardened outbound HTTP
  - `netguard.ts`: protocol/port/credential checks, connect-time IP validation, manual redirects, size and time caps
  - _Requirements: 4.1_

- [x] 2. Repository loading
  - [x] 2.1 Parse GitHub refs, download zipball (token optional), extract text files
  - [x] 2.2 Stream-decompress with per-file and total byte caps (zip-bomb safe)
  - [x] 2.3 Local working-tree loader that respects .gitignore (for hooks and CI)
  - _Requirements: 1.1, 1.3, 4.2_

- [x] 3. Repository rules
  - Secrets, env files, API auth/validation, rate limits, CORS, headers, RLS, SQL/NoSQL/command injection, path traversal, SSRF, XSS, weak crypto, insecure random, ReDoS, prototype pollution, unsafe deserialization, prompt injection, CI/Docker/TS hygiene, accessibility
  - OSV.dev dependency lookup
  - `frankenstack-ignore` suppressions
  - _Requirements: 1.1, 1.2, 1.4_

- [x] 4. Website rules
  - Transport, headers, cookies, CORS probe, mixed content, source maps, security.txt, accessibility, response size/time
  - _Requirements: 2.1_

- [x] 5. Scoring and agent brief
  - Weighted category scores, verdict, Markdown brief with verification instructions and "Not checked"
  - _Requirements: 3.3_

- [x] 6. Delivery
  - [x] 6.1 `POST /api/v1/analyze` with strict zod body and Markdown option
  - [x] 6.2 Stateless Streamable HTTP MCP server with three read-only tools
  - [x] 6.3 "Analyze existing app" view with client setup snippets
  - _Requirements: 3.1, 3.2, 4.4_

- [x] 7. Service hardening
  - Shared rate limit (Upstash REST) with fallback, optional API keys, structured logs, `/api/health`
  - _Requirements: 4.3, 4.5_

- [x] 8. Measured accuracy
  - Benchmark vs cr0hn/vulnerable-node ground truth with semgrep and njsscan baselines, held-out shop check
  - _Requirements: 5.1_
