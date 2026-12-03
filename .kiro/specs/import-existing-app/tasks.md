# Implementation Plan: Import an Existing App into the Bloodstream

- [x] 1. SQL schema parser
  - Tokenize CREATE TABLE / ALTER TABLE / CREATE INDEX, map Postgres types, table-level constraints
  - Tenant and PII detection
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [x] 2. Route and env importers
  - Route file → ApiResource with methods and path; merge `[id]` siblings
  - Express `app.get/post/...` routes (added after the first real import found none in an Express app)
  - Flags from analyzer findings; LLM routes become agent resources
  - `.env.example` keys, secret detection, hardcoded flag from findings, placeholder values only
  - _Requirements: 2.1, 2.2, 2.3, 3.1, 3.2, 4.3_

- [x] 3. Blueprint assembler
  - Stack and DevOps detection (Supabase/Postgres, Docker, AWS/Vercel, CI steps, non-root user)
  - Import summary and refusal when nothing importable is found
  - _Requirements: 1.6, 3.3, 4.2_

- [x] 4. Hand-off and agent access
  - REST `importBlueprint` option, "Open in the organs" button, audit entry
  - MCP `import_blueprint` tool
  - _Requirements: 4.1, 4.4, 5.1_

- [x] 5. Verification
  - [x] 5.1 Parser fixture checks in `npm test`
  - [x] 5.2 Real-repo imports: nextjs-subscription-payments (RLS on), vulnerable-node (RLS off)
  - [x] 5.3 Browser flow: analyze → open in organs → real tables in DB organ
  - _Requirements: 1.1, 1.2, 4.1_
