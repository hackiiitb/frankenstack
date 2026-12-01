/**
 * Production Readiness & Deployment Confidence score (0–100).
 *
 * Weights: Design/A11y 15%, API/Backend 20%, DB Safety 20%, Security 30%,
 * DevOps/FinOps 15%. Every check is derived from the live blueprint.
 */
import type { CategoryScore, ProjectBlueprint, ReadinessReport, ReadinessVerdict, ScoreCheck } from "@/types/blueprint";
import { evaluateDesignContrast } from "@/lib/engines/wcag";
import { scanBlueprint } from "@/lib/engines/securityEngine";
import { summarizePendingMigrations } from "@/lib/engines/migrationSimulator";
import { estimateCosts } from "@/lib/engines/finops";

export const CATEGORY_WEIGHTS = { design: 0.15, api: 0.2, database: 0.2, security: 0.3, devops: 0.15 } as const;

function check(id: string, label: string, value: number, weight: number, detail: string): ScoreCheck {
  return { id, label, value: Math.max(0, Math.min(1, value)), weight, detail };
}

function scoreOf(checks: ScoreCheck[]): number {
  const total = checks.reduce((s, c) => s + c.weight, 0);
  if (total === 0) return 100;
  return Math.round((checks.reduce((s, c) => s + c.value * c.weight, 0) / total) * 100);
}

function ratio(n: number, d: number): number {
  return d === 0 ? 1 : n / d;
}

export function scoreDesign(bp: ProjectBlueprint): CategoryScore {
  const checks = evaluateDesignContrast(bp.design).map((p) =>
    check(`a11y-${p.id}`, p.label, p.passed ? 1 : 0, p.weight, `${p.ratio}:1 (needs ${p.required}:1)`),
  );
  checks.push(check("radius", "Touch-friendly radius", bp.design.radius >= 2 && bp.design.radius <= 24 ? 1 : 0.5, 5, `${bp.design.radius}px`));
  return { key: "design", label: "Design / A11y", weight: CATEGORY_WEIGHTS.design, score: scoreOf(checks), checks };
}

export function scoreApi(bp: ProjectBlueprint): CategoryScore {
  const rs = bp.api.resources;
  const bodied = rs.filter((r) => r.methods.some((m) => m === "POST" || m === "PATCH"));
  const mutating = rs.filter((r) => r.methods.some((m) => m !== "GET"));
  const zod = bodied.filter((r) => r.zodValidation).length;
  const auth = mutating.filter((r) => r.authMutations).length;
  const limited = rs.filter((r) => r.rateLimited).length;
  const checks = [
    check("zod", "Zod validation coverage", ratio(zod, bodied.length), 25, `${zod}/${bodied.length} routes with bodies`),
    check("auth", "Authenticated mutations", ratio(auth, mutating.length), 25, `${auth}/${mutating.length} mutating routes`),
    check("rate", "Rate-limit coverage", ratio(limited, rs.length), 20, `${limited}/${rs.length} routes`),
    check("rbac", "RBAC enforced", bp.api.settings.rbac ? 1 : 0, 20, bp.api.settings.rbac ? `${bp.roles.length} roles enforced per route` : "Any signed-in user can call any route"),
    check("edge", "Edge middleware", bp.api.settings.edgeMiddleware ? 1 : 0, 10, bp.api.settings.edgeMiddleware ? "Headers + CORS at the edge" : "No middleware layer"),
  ];
  return { key: "api", label: "API / Backend", weight: CATEGORY_WEIGHTS.api, score: scoreOf(checks), checks };
}

export function scoreDatabase(bp: ProjectBlueprint): CategoryScore {
  const tables = bp.tables;
  const rls = tables.filter((t) => t.rlsEnabled).length;
  const sensitive = tables.filter((t) => t.sensitivity === "pii" || t.sensitivity === "phi");
  const sensitiveRls = sensitive.filter((t) => t.rlsEnabled).length;
  let fkTotal = 0;
  let fkIndexed = 0;
  for (const t of tables) {
    for (const c of t.columns) {
      if (!c.references || c.primaryKey) continue;
      fkTotal += 1;
      if (t.indexes.some((i) => i.columns[0] === c.name)) fkIndexed += 1;
    }
  }
  const pending = summarizePendingMigrations(bp);
  const migrationValue = pending.pending === 0 ? 1 : (pending.safe + pending.warning * 0.5) / pending.pending;
  const backups = bp.devops.backupsEnabled ? (bp.devops.backupRetentionDays >= 7 ? 1 : 0.5) : 0;
  const checks = [
    check("rls", "RLS coverage", ratio(rls, tables.length), 30, `${rls}/${tables.length} tables`),
    check("rls-sensitive", "RLS on PII/PHI tables", sensitive.length === 0 || sensitiveRls === sensitive.length ? 1 : 0, 20, `${sensitiveRls}/${sensitive.length} sensitive tables`),
    check("fk-index", "Foreign keys indexed", ratio(fkIndexed, fkTotal), 15, `${fkIndexed}/${fkTotal} FK columns lead an index`),
    check("migrations", "Pending migrations lock-safe", migrationValue, 25, pending.pending === 0 ? "No pending migrations" : `${pending.safe} safe · ${pending.warning} warning · ${pending.downtime} downtime`),
    check("backups", "Backups & retention", backups, 10, bp.devops.backupsEnabled ? `${bp.devops.backupRetentionDays}-day PITR` : "Backups disabled"),
  ];
  return { key: "database", label: "DB Safety", weight: CATEGORY_WEIGHTS.database, score: scoreOf(checks), checks };
}

export function scoreSecurity(bp: ProjectBlueprint): CategoryScore {
  const scan = scanBlueprint(bp);
  const checks = scan.checks.map((c) =>
    check(`sec-${c.id}`, c.title, c.passed ? 1 : 0, 1, c.passed ? "Pass" : `${c.findingCount} finding${c.findingCount > 1 ? "s" : ""}`),
  );
  return { key: "security", label: "Security", weight: CATEGORY_WEIGHTS.security, score: scan.score, checks };
}

export function scoreDevOps(bp: ProjectBlueprint): CategoryScore {
  const d = bp.devops;
  const cost = estimateCosts(bp);
  const aws = bp.stack.aws;
  const checks = [
    check("docker", "Multi-stage container build", !bp.stack.docker ? 0.5 : d.dockerMultiStage ? 1 : 0.4, 10, !bp.stack.docker ? "No container image (platform build)" : d.dockerMultiStage ? "deps → build → slim runtime" : "Single-stage image ships dev deps"),
    check("nonroot", "Non-root runtime user", !bp.stack.docker || d.dockerNonRoot ? 1 : 0, 10, !bp.stack.docker ? "Managed runtime" : d.dockerNonRoot ? "USER nextjs (uid 1001)" : "Container runs as root"),
    check("health", "Health check endpoint", d.healthcheck ? 1 : 0, 5, d.healthcheck ? "/api/health probed" : "No liveness probe"),
    check("ci-static", "CI lint + typecheck", (Number(d.ci.lint) + Number(d.ci.typecheck)) / 2, 15, `${d.ci.lint ? "lint ✓" : "lint ✗"} · ${d.ci.typecheck ? "tsc ✓" : "tsc ✗"}`),
    check("ci-test", "CI tests", d.ci.test ? 1 : 0, 10, d.ci.test ? "vitest on every PR" : "No automated tests"),
    check("ci-sec", "CI security scan", d.ci.securityScan ? 1 : 0, 15, d.ci.securityScan ? "npm audit + gitleaks" : "No dependency or secret scan"),
    check("budget", "Budget alarm", d.budgetAlarm ? 1 : 0, 15, d.budgetAlarm ? `Alerts at 80% / 100% of $${d.monthlyBudgetUsd}` : "Spend is unmonitored"),
    check("idle", "Idle-resource guard", !d.stagingEnvironment || d.idleAutoStop ? 1 : 0, 10, !d.stagingEnvironment ? "No staging environment" : d.idleAutoStop ? `Saves ≈ $${Math.round(cost.idleWasteMonthly)}/mo` : `≈ $${Math.round(cost.idleWasteMonthly)}/mo idle waste${aws ? "" : " (DB branch)"}`),
    check("in-budget", "Projected cost within budget", cost.overBudget ? Math.max(0, 1 - (cost.budgetUtilization - 1)) : 1, 10, `$${Math.round(cost.totalMonthly)} of $${cost.budgetUsd}`),
  ];
  return { key: "devops", label: "DevOps / FinOps", weight: CATEGORY_WEIGHTS.devops, score: scoreOf(checks), checks };
}

export function computeReadiness(bp: ProjectBlueprint): ReadinessReport {
  const categories = [scoreDesign(bp), scoreApi(bp), scoreDatabase(bp), scoreSecurity(bp), scoreDevOps(bp)];
  const overall = Math.round(categories.reduce((s, c) => s + c.score * c.weight, 0));
  const scan = scanBlueprint(bp);
  const pending = summarizePendingMigrations(bp);

  const blockers: string[] = [];
  for (const f of scan.findings.filter((x) => x.severity === "critical")) blockers.push(`${f.title} (${f.target}).`);
  for (const s of pending.simulations.filter((x) => x.effectiveRisk === "downtime")) {
    blockers.push(`Migration "${s.label}" will cause downtime on ${s.table} (${s.affectedRows.toLocaleString("en-US")} rows).`);
  }

  const risks: string[] = [];
  for (const f of scan.findings.filter((x) => x.severity === "high")) risks.push(`${f.title}.`);
  for (const s of pending.simulations.filter((x) => x.effectiveRisk === "warning")) risks.push(`Migration "${s.label}" needs an expand/contract rollout.`);
  for (const c of categories) {
    if (c.key === "security") continue;
    for (const ch of c.checks) if (ch.value < 0.5) risks.push(`${c.label}: ${ch.label} (${ch.detail}).`);
  }

  const strengths = categories.filter((c) => c.score >= 90).map((c) => `${c.label} is at ${c.score}/100.`);

  let verdict: ReadinessVerdict;
  if (blockers.length > 0 || overall < 65) verdict = "no-go";
  else if (overall >= 85 && risks.length <= 2) verdict = "go";
  else verdict = "conditional";

  const headline =
    verdict === "go"
      ? `GO: ${bp.name} scores ${overall}/100 with no blockers. Ship it behind standard monitoring.`
      : verdict === "conditional"
        ? `CONDITIONAL GO: ${overall}/100. No blockers, but ${risks.length} open risk${risks.length === 1 ? "" : "s"} should be closed before general availability.`
        : `NO-GO: ${overall}/100 with ${blockers.length} blocker${blockers.length === 1 ? "" : "s"}. Shipping now risks ${blockers.length ? "data exposure or downtime" : "an unstable launch"}.`;

  return { overall, categories, verdict, headline, blockers, risks: risks.slice(0, 12), strengths };
}
