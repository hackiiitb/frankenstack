import type { GeneratedFile, ProjectBlueprint, ReadinessReport, SecurityScanResult } from "@/types/blueprint";
import type { FinOpsEstimate } from "@/lib/engines/finops";
import { migrationsDir } from "@/lib/generators/sqlCode";
import { schemaName } from "@/lib/generators/apiCode";
import { formatUsd, singularize, toTitle } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Starter scaffolding                                                 */
/* ------------------------------------------------------------------ */

export function starterPackageJson(bp: ProjectBlueprint): string {
  const deps: Record<string, string> = {
    next: "^15.5.0",
    react: "^19.1.0",
    "react-dom": "^19.1.0",
    zod: "^3.24.1",
  };
  if (bp.stack.database === "supabase") {
    deps["@supabase/ssr"] = "^0.5.2";
    deps["@supabase/supabase-js"] = "^2.47.10";
  } else {
    deps.postgres = "^3.4.5";
    deps.jose = "^5.9.6";
  }
  return `${JSON.stringify(
    {
      name: bp.slug,
      version: "0.1.0",
      private: true,
      scripts: {
        dev: "next dev",
        build: "next build",
        start: "next start",
        lint: "eslint .",
        typecheck: "tsc --noEmit",
        test: "vitest run",
      },
      dependencies: deps,
      devDependencies: {
        "@eslint/eslintrc": "^3.2.0",
        "@types/node": "^22.10.0",
        "@types/react": "^19.1.0",
        "@types/react-dom": "^19.1.0",
        autoprefixer: "^10.4.20",
        eslint: "^9.17.0",
        "eslint-config-next": "^15.5.0",
        postcss: "^8.4.49",
        tailwindcss: "^3.4.17",
        typescript: "^5.7.2",
        vitest: "^2.1.8",
      },
    },
    null,
    2,
  )}\n`;
}

export function starterTsconfig(): string {
  return `${JSON.stringify(
    {
      compilerOptions: {
        target: "ES2022",
        lib: ["dom", "dom.iterable", "esnext"],
        skipLibCheck: true,
        strict: true,
        noEmit: true,
        esModuleInterop: true,
        module: "esnext",
        moduleResolution: "bundler",
        resolveJsonModule: true,
        isolatedModules: true,
        jsx: "preserve",
        incremental: true,
        plugins: [{ name: "next" }],
        paths: { "@/*": ["./src/*"] },
      },
      include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
      exclude: ["node_modules", "terraform"],
    },
    null,
    2,
  )}\n`;
}

export function starterPostcss(): string {
  return `const config = {\n  plugins: {\n    tailwindcss: {},\n    autoprefixer: {},\n  },\n};\n\nexport default config;\n`;
}

export function starterEslint(): string {
  return `import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const eslintConfig = [
  { ignores: [".next/**", "node_modules/**", "terraform/**", "next-env.d.ts"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // Underscore-prefixed parameters are intentionally unused (shared repo/handler signatures).
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
];

export default eslintConfig;
`;
}

export function starterGitignore(): string {
  return `node_modules/\n.next/\nout/\ncoverage/\n.env\n.env*.local\n*.tsbuildinfo\nnext-env.d.ts\nterraform/.terraform/\n*.tfstate*\n.DS_Store\n`;
}

export function starterLayout(bp: ProjectBlueprint): string {
  return `import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: ${JSON.stringify(bp.name)},
  description: ${JSON.stringify(bp.tagline)},
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-surface text-foreground antialiased">{children}</body>
    </html>
  );
}
`;
}

function jsxText(input: string): string {
  return input.replace(/[{}<>]/g, "");
}

export function starterPage(bp: ProjectBlueprint): string {
  const entities = bp.api.resources.filter((r) => r.kind === "crud").slice(0, 6);
  const cards = entities
    .map(
      (r) => `        <div className="rounded border border-border bg-surface-alt p-5">
          <p className="font-display text-lg font-semibold">${jsxText(toTitle(r.name))}</p>
          <p className="mt-1 font-mono text-sm text-muted">${r.methods.join(" · ")} ${r.path}</p>
        </div>`,
    )
    .join("\n");
  return `export default function Home() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-16">
      <p className="text-sm font-medium text-accent">${jsxText(bp.domain)}</p>
      <h1 className="mt-2 font-display text-4xl font-bold">${jsxText(bp.name)}</h1>
      <p className="mt-3 max-w-2xl text-muted">${jsxText(bp.tagline)}</p>
      <div className="mt-6 flex gap-3">
        <a href="/api/health" className="rounded bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
          Health check
        </a>
      </div>
      <section className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
${cards}
      </section>
    </main>
  );
}
`;
}

export function starterTest(bp: ProjectBlueprint): string {
  const crud = bp.api.resources.find((r) => r.kind === "crud" && r.entity);
  const table = crud ? bp.tables.find((t) => t.name === crud.entity) : undefined;
  if (!table) {
    return `import { describe, expect, it } from "vitest";

describe("smoke", () => {
  it("runs", () => expect(true).toBe(true));
});
`;
  }
  const schema = schemaName(table.name, "create");
  return `import { describe, expect, it } from "vitest";
import { ${schema} } from "@/lib/validation/${table.name}";

describe("${singularize(table.name)} validation", () => {
  it("rejects server-owned fields (mass assignment)", () => {
    expect(${schema}.safeParse({ org_id: "00000000-0000-0000-0000-000000000000" }).success).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(${schema}.safeParse({ is_admin: true }).success).toBe(false);
  });
});
`;
}

export function vitestConfig(): string {
  return `import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { environment: "node" },
});
`;
}

/* ------------------------------------------------------------------ */
/* README + Kiro architecture spec                                     */
/* ------------------------------------------------------------------ */

export interface DocsContext {
  readiness: ReadinessReport;
  security: SecurityScanResult;
  cost: FinOpsEstimate;
}

export function readme(bp: ProjectBlueprint, ctx: DocsContext): string {
  const dir = migrationsDir(bp);
  const dbSetup =
    bp.stack.database === "supabase"
      ? "```bash\nnpx supabase link --project-ref <your-ref>\nnpx supabase db push\n```"
      : `\`\`\`bash\nfor f in ${dir}/*.sql; do psql "$DATABASE_URL" -f "$f"; done\n\`\`\``;
  const deploy = bp.stack.aws
    ? `### AWS (Terraform)\n\n\`\`\`bash\ncd terraform\nterraform init\nterraform apply -var image=<ecr-image-uri> -var alert_email=you@example.com -var db_password=<strong-password> -var acm_certificate_arn=<arn>\n\`\`\``
    : "### Vercel\n\n```bash\nnpx vercel link\nnpx vercel env add <each key from .env.example>\nnpx vercel --prod\n```";
  const scoreRows = ctx.readiness.categories
    .map((c) => `| ${c.label} | ${Math.round(c.weight * 100)}% | ${c.score}/100 |`)
    .join("\n");
  const open = ctx.security.findings.length
    ? ctx.security.findings.map((f) => `- **${f.severity.toUpperCase()}** ${f.title} (\`${f.target}\`)`).join("\n")
    : "- None. All 8 checks pass.";

  return `# ${bp.name}

${bp.tagline}

Generated by **FrankenStack** at revision ${bp.revision}. Stack: Next.js App Router · ${bp.stack.database === "supabase" ? "Supabase" : "PostgreSQL"}${bp.stack.docker ? " · Docker" : ""} · ${bp.stack.aws ? "AWS (Terraform)" : "Vercel"}.

## Production readiness: ${ctx.readiness.overall}/100 (${ctx.readiness.verdict.toUpperCase()})

${ctx.readiness.headline}

| Category | Weight | Score |
| --- | --- | --- |
${scoreRows}

### Open security findings

${open}

## Quick start

\`\`\`bash
cp .env.example .env.local   # fill in real values
npm install
npm run dev
\`\`\`

## Database

Migrations live in \`${dir}/\`: schema, RLS policies, then any pending migrations (zero-downtime ones are split into steps; run steps with \`CONCURRENTLY\` outside a transaction).

${dbSetup}

## Deploy

${deploy}

Estimated monthly cost at ${ctx.cost.monthlyRequestsMillions}M requests/month: **${formatUsd(ctx.cost.totalMonthly)}** (budget ${formatUsd(ctx.cost.budgetUsd)}).${ctx.cost.idleWasteMonthly > 0 ? ` Idle guard ${bp.devops.idleAutoStop ? "saves" : "would save"} ${formatUsd(ctx.cost.idleWasteMonthly)}/month on staging.` : ""}

## Layout

| Path | Purpose |
| --- | --- |
| \`src/app/api/**\` | Typed route handlers (auth, RBAC, Zod, rate limiting) |
| \`src/lib/validation/*\` | Zod request schemas per entity |
| \`src/middleware.ts\` | CORS allow-list and security headers |
| \`${dir}/\` | SQL DDL, RLS policies, migrations |
| \`.github/workflows/ci.yml\` | Lint, typecheck, test, security scan |
${bp.stack.docker ? "| `Dockerfile` | Multi-stage production image |\n" : ""}${bp.stack.aws ? "| `terraform/main.tf` | AWS infra + budget alarm + idle-resource guard |\n" : "| `vercel.json` | Vercel deployment config |\n"}| \`.kiro/specs/architecture.md\` | Architecture spec |
`;
}

export function architectureSpec(bp: ProjectBlueprint, ctx: DocsContext): string {
  const tables = bp.tables
    .map((t) => `| \`${t.name}\` | ${t.sensitivity.toUpperCase()} | ${t.tenantScoped ? "org_id" : "-"} | ${t.rlsEnabled ? "on" : "**OFF**"} | ${t.estimatedRows.toLocaleString("en-US")} |`)
    .join("\n");
  const routes = bp.api.resources
    .map((r) => `| \`${r.path}\` | ${r.methods.join(", ")} | ${r.authMutations ? "yes" : "**no**"} | ${r.zodValidation ? "yes" : "**no**"} | ${r.rateLimited ? "yes" : "**no**"} | ${r.kind === "agent" ? (r.promptGuard ? "guarded" : "**raw**") : "-"} |`)
    .join("\n");
  const pending = bp.migrations.filter((m) => m.status === "pending");
  const relations = bp.tables
    .flatMap((t) => t.columns.filter((c) => c.references).map((c) => `  ${t.name} }o--|| ${(c.references?.table ?? "").replace(".", "_")} : "${c.name}"`))
    .join("\n");

  return `# ${bp.name}: Architecture Spec

## Overview

- **Product:** ${bp.tagline}
- **Domain:** ${bp.domain}
- **Tenancy:** ${bp.multiTenant ? "multi-tenant (org_id on every business table, enforced by RLS)" : "single-tenant"}
- **Roles:** ${bp.roles.join(", ")} (RBAC ${bp.api.settings.rbac ? "enforced" : "disabled"})
- **AI:** ${bp.ai.enabled ? `${bp.ai.provider} \`${bp.ai.model}\`, input cap ${bp.ai.maxInputChars} chars` : "none"}

## Request flow

\`\`\`mermaid
flowchart LR
  Client --> Edge[Edge middleware: CORS + headers]
  Edge --> Auth[Auth / RBAC]
  Auth --> API[Typed route handlers + Zod]
  API --> DB[(PostgreSQL + RLS)]${bp.api.settings.cacheLayer ? "\n  API --> Cache[(Redis cache)]" : ""}${bp.ai.enabled ? "\n  API --> LLM[LLM provider via prompt guard]" : ""}
\`\`\`

## Data model

\`\`\`mermaid
erDiagram
${relations || "  users"}
\`\`\`

| Table | Sensitivity | Tenant key | RLS | Est. rows |
| --- | --- | --- | --- | --- |
${tables}

## API surface

| Path | Methods | Auth on writes | Zod | Rate limit | Prompt guard |
| --- | --- | --- | --- | --- | --- |
${routes}

## Pending migrations

${pending.length ? pending.map((m) => `- ${m.label}: strategy \`${m.strategy}\``).join("\n") : "- None"}

## Requirements

1. WHEN any request reads or writes tenant data THEN the database SHALL enforce RLS keyed on the caller's organization.
2. WHEN a POST, PATCH or DELETE arrives without a valid session THEN the API SHALL return 401.
3. WHEN a request body contains unknown or server-owned fields THEN the API SHALL return 400.
4. WHEN a caller exceeds ${bp.api.settings.rateLimitPerMinute} requests per minute THEN the API SHALL return 429 with Retry-After.
5. WHEN monthly spend is forecast above ${formatUsd(bp.devops.monthlyBudgetUsd)} THEN the budget alarm SHALL notify the on-call email.${bp.ai.enabled ? "\n6. WHEN user text is sent to the LLM THEN it SHALL be length-capped, screened and isolated from system instructions." : ""}

## Readiness at export

**${ctx.readiness.overall}/100, ${ctx.readiness.verdict.toUpperCase()}.** ${ctx.readiness.headline}

${ctx.readiness.blockers.length ? `Blockers:\n${ctx.readiness.blockers.map((b) => `- ${b}`).join("\n")}` : "No blockers."}
`;
}

export function docsFiles(bp: ProjectBlueprint, ctx: DocsContext): GeneratedFile[] {
  return [
    { path: "README.md", content: readme(bp, ctx), language: "md", organ: "docs" },
    { path: ".kiro/specs/architecture.md", content: architectureSpec(bp, ctx), language: "md", organ: "docs" },
    { path: "package.json", content: starterPackageJson(bp), language: "json", organ: "docs" },
    { path: "tsconfig.json", content: starterTsconfig(), language: "json", organ: "docs" },
    { path: "postcss.config.mjs", content: starterPostcss(), language: "ts", organ: "docs" },
    { path: "eslint.config.mjs", content: starterEslint(), language: "ts", organ: "docs" },
    { path: ".gitignore", content: starterGitignore(), language: "text", organ: "docs" },
    { path: "vitest.config.ts", content: vitestConfig(), language: "ts", organ: "docs" },
    { path: "tests/validation.test.ts", content: starterTest(bp), language: "ts", organ: "docs" },
    { path: "src/app/layout.tsx", content: starterLayout(bp), language: "tsx", organ: "design" },
    { path: "src/app/page.tsx", content: starterPage(bp), language: "tsx", organ: "design" },
  ];
}
