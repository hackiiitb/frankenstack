/** Assembles a full ProjectBlueprint from a repository snapshot and its analyzer findings. */
import type { DevOpsConfig, ProjectBlueprint, StackPreferences } from "@/types/blueprint";
import type { Finding } from "@/lib/analyzer/types";
import type { RepoSnapshot } from "@/lib/analyzer/repoSource";
import { AnalysisError } from "@/lib/analyzer/types";
import { defaultDevOps, synthesizeBlueprint } from "@/lib/engines/synthesizer";
import { slugify } from "@/lib/utils";
import { parseSchema } from "@/lib/analyzer/importer/sql";
import { importEnv, importRoutes } from "@/lib/analyzer/importer/api";

export function importBlueprint(snap: RepoSnapshot, findings: Finding[], stackNames: string[], now = new Date().toISOString()): ProjectBlueprint {
  const sqlFiles = snap.files.filter((f) => f.path.endsWith(".sql") && !/(^|\/)(seed|fixtures?|test)s?\//i.test(f.path));
  const schema = parseSchema(sqlFiles);
  const tableNames = new Set(schema.tables.map((t) => t.name));
  const has = (s: string) => stackNames.includes(s);
  const text = (re: RegExp) => snap.files.some((f) => re.test(f.path));
  const content = (pathRe: RegExp, re: RegExp) => snap.files.some((f) => pathRe.test(f.path) && re.test(f.content));
  const flagged = (rule: string) => findings.some((f) => f.rule === rule || f.rule.startsWith(`${rule}.`));

  const stack: StackPreferences = {
    framework: "nextjs",
    database: has("Supabase") ? "supabase" : "postgresql",
    docker: snap.allPaths.some((p) => /(^|\/)Dockerfile$/.test(p)),
    aws: text(/\.tf$/) || content(/package\.json$/, /"(@aws-sdk\/|aws-cdk|sst)/),
  };
  const roles = ["owner", "admin", "member"];
  const name = snap.ref.repo;
  const base = synthesizeBlueprint({ prompt: `Imported from ${snap.ref.owner}/${snap.ref.repo}`, stack, name, multiTenant: schema.tables.some((t) => t.tenantScoped), ai: false, now });
  const routes = importRoutes(snap.files, findings, roles, tableNames);
  const env = importEnv(snap.files, findings);
  if (schema.tables.length === 0 && routes.length === 0) {
    throw new AnalysisError("Nothing to import: no CREATE TABLE statements in .sql files, no Next.js route files (app/**/route.ts, pages/api/**) and no Express routes.", 422);
  }

  const ci = snap.files.filter((f) => /^\.github\/workflows\/.+\.ya?ml$/.test(f.path)).map((f) => f.content).join("\n");
  const docker = snap.files.find((f) => /(^|\/)Dockerfile$/.test(f.path))?.content ?? "";
  const tf = snap.files.filter((f) => f.path.endsWith(".tf")).map((f) => f.content).join("\n");
  const devops: DevOpsConfig = {
    ...defaultDevOps(schema.tables.some((t) => t.sensitivity === "phi")),
    dockerMultiStage: (docker.match(/^\s*FROM\s/gim) ?? []).length >= 2,
    dockerNonRoot: /^\s*USER\s+(?!root\b)\S+/im.test(docker),
    healthcheck: /HEALTHCHECK/i.test(docker) || text(/(^|\/)app\/api\/health(z)?\/route\./),
    ci: { lint: /\blint\b/.test(ci), typecheck: /\b(typecheck|tsc)\b/.test(ci), test: /\b(test|vitest|jest|playwright)\b/.test(ci), securityScan: /\b(audit|snyk|trivy|gitleaks|codeql|semgrep|osv)\b/i.test(ci) },
    budgetAlarm: /aws_budgets_budget|aws_cloudwatch_metric_alarm/.test(tf),
    idleAutoStop: /aws_scheduler_schedule|stop_instances|StopDBInstance/i.test(tf),
    stagingEnvironment: /staging/i.test(tf + ci),
  };

  const missing = (h: string) => findings.some((f) => f.rule === `security.missing-header.${h}`);
  const skipped = [...schema.skipped];
  if (sqlFiles.length === 0) skipped.push("No .sql migrations found, so the Database organ has no tables (ORM schemas such as Prisma are not imported yet).");
  if (routes.length === 0) skipped.push("No Next.js route handlers or Express routes found, so the API organ is empty.");
  if (env.length === 0) skipped.push("No .env.example found, so environment variables were not imported.");

  return {
    ...base,
    id: `bp_import_${slugify(`${snap.ref.owner}-${snap.ref.repo}`)}`,
    name,
    slug: slugify(name),
    tagline: `${snap.ref.owner}/${snap.ref.repo}, reconstructed from its source`,
    domain: "Imported repo",
    presetId: null,
    tables: schema.tables,
    api: {
      settings: {
        ...base.api.settings,
        rbac: content(/\.(t|j)sx?$/, /\b(role|roles|permission|can\(|ability|rbac)\b/i),
        corsOrigins: flagged("security.cors-wildcard") ? ["*"] : base.api.settings.corsOrigins,
        edgeMiddleware: text(/(^|\/)(src\/)?middleware\.[jt]s$/),
        securityHeaders: { csp: !missing("content-security-policy"), hsts: !missing("strict-transport-security"), frameOptions: !missing("x-frame-options"), contentTypeOptions: true, referrerPolicy: true },
      },
      resources: routes,
    },
    env,
    ai: routes.some((r) => r.kind === "agent") ? { enabled: true, provider: "openai", model: "", maxInputChars: 4000 } : base.ai,
    devops,
    migrations: [],
    importSummary: {
      source: `github.com/${snap.ref.owner}/${snap.ref.repo}@${snap.ref.ref}`,
      importedAt: now,
      tables: schema.tables.length,
      columns: schema.tables.reduce((n, t) => n + t.columns.length, 0),
      routes: routes.length,
      agentRoutes: routes.filter((r) => r.kind === "agent").length,
      envVars: env.length,
      sqlFiles: sqlFiles.length,
      skipped,
    },
  };
}
