/** Fixture checks for the SQL schema importer (part of npm test). */
import { parseSchema, splitStatements } from "@/lib/analyzer/importer/sql";

const SQL = `
-- comment; with a semicolon
create extension if not exists "uuid-ossp";
CREATE TABLE IF NOT EXISTS public."Customers" (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations(id) on delete cascade,
  email text not null unique,
  full_name varchar(120),
  amount numeric(10, 2) default 0,
  meta jsonb default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table orders (
  id bigserial,
  customer_id uuid not null,
  status text check (status in ('a', 'b')),
  constraint orders_pk primary key (id),
  constraint orders_customer_fk foreign key (customer_id) references public.customers (id) on delete restrict
);
create table auth.secrets (id uuid);
alter table only public.customers enable row level security;
alter table orders add column if not exists notes text;
create unique index concurrently if not exists orders_status_idx on orders using btree (status, customer_id);
create function f() returns trigger language plpgsql as $$ begin new.x := ';'; return new; end $$;
`;

let failed = 0;
const ok = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  import: ${name}${extra ? "  · " + extra : ""}`);
  if (!cond) failed++;
};

ok("dollar-quoted bodies and comments do not split statements", splitStatements(SQL).length === 8, String(splitStatements(SQL).length));
const { tables } = parseSchema([{ path: "db/schema.sql", content: SQL }]);
const customers = tables.find((t) => t.name === "customers");
const orders = tables.find((t) => t.name === "orders");
ok("quoted, schema-qualified name normalized", Boolean(customers));
ok("non-public schemas ignored", !tables.some((t) => t.name.startsWith("auth")));
ok("column types mapped", customers?.columns.map((c) => c.type).join(",") === "uuid,uuid,text,varchar,numeric,jsonb,timestamptz", customers?.columns.map((c) => c.type).join(","));
ok("inline FK with on delete", customers?.columns.find((c) => c.name === "org_id")?.references?.onDelete === "cascade");
ok("tenant scope from org_id", customers?.tenantScoped === true);
ok("PII detected", customers?.sensitivity === "pii" && customers.columns.find((c) => c.name === "email")?.sensitive === true);
ok("RLS from ALTER TABLE ONLY", customers?.rlsEnabled === true && orders?.rlsEnabled === false);
ok("table-level PK and FK applied", orders?.columns.find((c) => c.name === "id")?.primaryKey === true && orders.columns.find((c) => c.name === "customer_id")?.references?.table === "customers");
ok("check constraint does not break the column", orders?.columns.find((c) => c.name === "status")?.type === "text");
ok("ALTER TABLE ADD COLUMN", Boolean(orders?.columns.find((c) => c.name === "notes")));
ok("unique multi-column index", orders?.indexes.some((i) => i.unique && i.columns.join(",") === "status,customer_id") === true);
ok("defaults kept", customers?.columns.find((c) => c.name === "meta")?.default === "'{}'::jsonb", customers?.columns.find((c) => c.name === "meta")?.default);

process.exitCode = failed ? 1 : 0;

// ---- routes and env (task 2) ----
import { importEnv, importRoutes, routePath } from "@/lib/analyzer/importer/api";
ok("route path from app router file", routePath("src/app/api/invoices/[id]/route.ts") === "/api/invoices");
ok("route groups dropped", routePath("app/(dashboard)/api/team/route.ts") === "/api/team");
ok("pages/api index", routePath("pages/api/users/index.ts") === "/api/users");
const routeFiles = [
  { path: "app/api/invoices/route.ts", content: "export async function GET(){}\nexport async function POST(req){ const b = await req.json(); }" },
  { path: "app/api/invoices/[id]/route.ts", content: "export async function DELETE(){}\nexport const PUT = handler;" },
  { path: "app/api/chat/route.ts", content: "import OpenAI from 'openai';\nexport async function POST(){}" },
];
const fakeFindings = [
  { rule: "api.unauthenticated-mutation", location: "app/api/invoices/[id]/route.ts" },
  { rule: "api.no-rate-limit", location: "(repository)" },
  { rule: "llm.prompt-injection", location: "app/api/chat/route.ts" },
  { rule: "security.hardcoded-secret", location: "x.ts", title: "Credential hardcoded", evidence: "STRIPE_SECRET_KEY = \"sk…\"" },
] as unknown as Parameters<typeof importRoutes>[1];
const routes = importRoutes(routeFiles, fakeFindings, ["admin", "member"], new Set(["invoices"]));
const inv = routes.find((r) => r.path === "/api/invoices");
ok("[id] sibling merged into collection with all methods", inv?.methods.join(",") === "GET,POST,PATCH,DELETE", inv?.methods.join(","));
ok("auth flag from findings", inv?.authMutations === false);
ok("entity linked to imported table", inv?.entity === "invoices");
ok("repo-level rate-limit finding applies", routes.every((r) => !r.rateLimited));
ok("LLM route imported as agent without guard", routes.find((r) => r.path === "/api/chat")?.kind === "agent" && routes.find((r) => r.path === "/api/chat")?.promptGuard === false);
const env = importEnv([{ path: ".env.example", content: "DATABASE_URL=postgres://u:p@h/db\nNEXT_PUBLIC_SITE_URL=https://x\nSTRIPE_SECRET_KEY=sk_test_x\n# comment\n" }], fakeFindings);
ok("env keys imported, values replaced", env.length === 3 && env.every((e) => e.exampleValue.startsWith("<")));
ok("secret detection", env.find((e) => e.key === "DATABASE_URL")?.secret === true && env.find((e) => e.key === "NEXT_PUBLIC_SITE_URL")?.secret === false);
ok("hardcoded flag from findings", env.find((e) => e.key === "STRIPE_SECRET_KEY")?.hardcoded === true);
process.exitCode = failed ? 1 : 0;
