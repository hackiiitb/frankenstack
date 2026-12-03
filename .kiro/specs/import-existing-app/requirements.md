# Requirements: Import an Existing App into the Bloodstream

## Introduction

Today the analyzer and the five organs are separate halves. This feature converts a real repository
into a `ProjectBlueprint` so Design, API, Database, Security and DevOps/FinOps all operate on the
user's actual app: its real schema, real routes, real env vars, real Docker and CI setup.

## Requirement 1: Reconstruct the schema from SQL

**User story:** As a founder with a live Postgres or Supabase app, I want to see my real tables in
the DB Time-Traveler, so that I can dry-run migrations against them before I ship.

1.1 WHEN the repo contains `.sql` files THE SYSTEM SHALL parse each `CREATE TABLE` into a table with
its columns, types (mapped to the blueprint's column types), nullability, primary key, unique,
defaults and foreign keys.

1.2 WHEN a later `ALTER TABLE … ENABLE ROW LEVEL SECURITY` exists for a table THE SYSTEM SHALL mark
that table's RLS as enabled; otherwise as disabled.

1.3 WHEN `CREATE INDEX` statements exist THE SYSTEM SHALL attach them to their tables.

1.4 WHEN a table has an `org_id`, `tenant_id`, `workspace_id` or `team_id` column THE SYSTEM SHALL
mark it tenant-scoped.

1.5 WHEN a column name suggests personal data (email, phone, name, address, dob, ssn, salary) THE
SYSTEM SHALL mark it sensitive and raise the table's sensitivity to PII.

1.6 IF no SQL schema is found THEN THE SYSTEM SHALL say so in the import summary and keep only the
detected routes.

## Requirement 2: Reconstruct the API from route files

2.1 WHEN Next.js `app/**/route.ts` or `pages/api/**` files exist THE SYSTEM SHALL create one API
resource per route with its exported HTTP methods.

2.2 THE SYSTEM SHALL set each resource's auth, Zod validation and rate-limit flags from what the same
analyzer rules detect in that file, so the Security organ reports the same gaps the analyzer found.

2.3 WHEN a route file calls an LLM SDK THE SYSTEM SHALL create an agent resource with its prompt-guard
flag set from the prompt-injection rule.

## Requirement 3: Reconstruct environment, stack and DevOps

3.1 WHEN `.env.example` (or `.env.sample`) exists THE SYSTEM SHALL import its keys, marking keys that
look like secrets as secret.

3.2 WHEN the analyzer found a hardcoded secret for a key THE SYSTEM SHALL mark that env var as
hardcoded so the Security organ flags it.

3.3 THE SYSTEM SHALL detect Supabase vs Postgres, Docker, Terraform/AWS vs Vercel, a CI workflow and
its lint/typecheck/test/security steps, and a non-root Dockerfile user, and set the blueprint's stack
and DevOps fields accordingly.

## Requirement 4: Hand-off into the organs

4.1 WHEN a repo report is shown THE SYSTEM SHALL offer "Open in the organs", which replaces the
sandbox blueprint with the imported one through `replaceBlueprint()` and records an audit entry.

4.2 THE imported blueprint SHALL be named after the repository and SHALL carry an import summary
(counts of tables, routes, env vars and anything that could not be imported).

4.3 THE SYSTEM SHALL never import secret values: env var example values are replaced with
placeholders.

4.4 WHEN the import is opened THE SYSTEM SHALL keep the user's previous sandbox recoverable through
the normal Reset Sandbox or preset buttons.

## Requirement 5: Agent access

5.1 THE MCP server SHALL expose `import_blueprint`, returning the imported blueprint as structured
content and a short summary, so an agent can reason over the reconstructed schema and routes.
