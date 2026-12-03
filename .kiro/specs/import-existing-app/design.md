# Design: Import an Existing App into the Bloodstream

## Architecture

```mermaid
flowchart LR
  Repo[GitHub repo] --> Load[repoSource.loadRepo]
  Load --> Rules[REPO_RULES findings]
  Load --> SQL[sqlImport.parseSchema]
  Load --> Routes[apiImport.routes]
  Load --> Env[envImport]
  Rules --> Flags[per-file flags: auth, zod, rate limit, prompt guard, hardcoded keys]
  SQL --> BP[importBlueprint]
  Routes --> BP
  Flags --> BP
  Env --> BP
  BP -->|replaceBlueprint| Organs[Five organs + readiness]
  BP -->|MCP import_blueprint| Agent
```

A new module `src/lib/analyzer/importer/` holds three pure parsers and one assembler:

- `sql.ts` – a tolerant tokenizer for `CREATE TABLE`, `ALTER TABLE … ENABLE ROW LEVEL SECURITY`,
  `ALTER TABLE … ADD [COLUMN]` and `CREATE [UNIQUE] INDEX`. It strips comments and quoted identifiers,
  splits column lists on top-level commas (ignoring commas inside parentheses), and maps Postgres
  types to `ColumnType`. Table-level `PRIMARY KEY (…)`, `UNIQUE (…)` and `FOREIGN KEY … REFERENCES`
  constraints are applied to their columns.
- `api.ts` – maps route files to `ApiResource`s. The path comes from the file location
  (`app/api/invoices/[id]/route.ts` → `/api/invoices`); `[id]` siblings merge into their collection.
- `env.ts` – reads `.env.example`/`.env.sample` keys only.
- `index.ts` – `importBlueprint(snapshot, findings)` builds a full `ProjectBlueprint` by starting from
  `synthesizeBlueprint` defaults (design tokens, roles, DevOps defaults) and overwriting tables, API,
  env, stack and DevOps with what was detected.

## Why reuse the analyzer's findings

Route flags come from the same findings the analyzer already reported (`api.unauthenticated-mutation`,
`api.unvalidated-body`, `api.no-rate-limit`, `llm.prompt-injection`, `security.hardcoded-secret`,
`database.rls-disabled`). The Security organ then shows exactly the gaps the report listed. One truth,
two views.

## Data shown to the user

`ImportSummary { tables, columns, routes, agentRoutes, envVars, sqlFiles, skipped: string[] }` is
stored on the blueprint as `importSummary` and shown on the Workbench.

## Error handling

Unparseable statements are skipped and named in `skipped`. An import with zero tables and zero routes
is refused with a message explaining what the importer looks for.

## Testing strategy

- Unit checks in `scripts/import-check.ts` against a fixture covering composite keys, inline and
  table-level FKs, quoted identifiers, `IF NOT EXISTS`, schema-qualified names and RLS statements.
- Import of `vercel/nextjs-subscription-payments` (real Supabase schema with RLS) must reproduce its
  tables with RLS on, and its routes.
- Import of `cr0hn/vulnerable-node` must reproduce RLS off, so the Security organ reports it.
- Browser flow: analyze → Open in the organs → DB organ shows the real tables.
