/** Public entry points: analyze a GitHub repo, a live website, or both. */
import { loadFromDirectory, loadRepo, type RepoSnapshot } from "@/lib/analyzer/repoSource";
import { REPO_RULES, apiFiles, buildCtx } from "@/lib/analyzer/repoRules";
import { ruleDependencies } from "@/lib/analyzer/deps";
import { SITE_RULES, detectSiteStack, loadSite } from "@/lib/analyzer/siteRules";
import { agentBrief, scoreFindings, sortFindings } from "@/lib/analyzer/report";
import type { AnalysisReport, Finding } from "@/lib/analyzer/types";
import type { ProjectBlueprint } from "@/types/blueprint";
import { importBlueprint } from "@/lib/analyzer/importer";

export { AnalysisError } from "@/lib/analyzer/types";
export type { AnalysisReport, Finding } from "@/lib/analyzer/types";

/**
 * A confirmed false positive is silenced with a comment on the same line or the
 * line above: `// frankenstack-ignore <rule-id>: <reason>`. A reason is required,
 * and every suppression is still listed in the report.
 */
function applySuppressions(findings: Finding[], files: Array<{ path: string; content: string }>) {
  const kept: Finding[] = [];
  const suppressed: Finding[] = [];
  const lines = new Map(files.map((f) => [f.path, f.content.split("\n")]));
  for (const f of findings) {
    const src = f.line ? lines.get(f.location) : undefined;
    const near = src ? [src[f.line! - 1], src[f.line! - 2]].join("\n") : "";
    const m = /frankenstack-ignore\s+([a-z0-9.-]+)\s*:\s*\S/.exec(near);
    if (m && (m[1] === f.rule || f.rule.startsWith(`${m[1]}.`))) suppressed.push(f);
    else kept.push(f);
  }
  return { kept, suppressed };
}

function finish(base: Omit<AnalysisReport, "agentBrief" | "score" | "verdict" | "categories">, cats: Parameters<typeof scoreFindings>[1]): AnalysisReport {
  const findings = sortFindings(base.findings);
  const scored = scoreFindings(findings, cats);
  const partial = { ...base, findings, ...scored };
  return { ...partial, agentBrief: agentBrief(partial) };
}

export async function analyzeRepo(repo: string, opts: { githubToken?: string; checkDependencies?: boolean } = {}): Promise<AnalysisReport> {
  return analyzeSnapshot(await loadRepo(repo, opts.githubToken), opts);
}

/** Analyzes a repo and reconstructs it as a ProjectBlueprint the five organs can work on. */
export async function analyzeAndImport(repo: string, opts: { githubToken?: string; checkDependencies?: boolean } = {}): Promise<{ report: AnalysisReport; blueprint: ProjectBlueprint }> {
  const snap = await loadRepo(repo, opts.githubToken);
  const report = await analyzeSnapshot(snap, opts);
  return { report, blueprint: importBlueprint(snap, report.findings, report.stack) };
}

/** Analyzes a local checkout: same rules, no network except the optional OSV lookup. */
export async function analyzeDirectory(dir: string, opts: { checkDependencies?: boolean } = {}): Promise<AnalysisReport> {
  return analyzeSnapshot(await loadFromDirectory(dir), opts);
}

async function analyzeSnapshot(snap: RepoSnapshot, opts: { checkDependencies?: boolean }): Promise<AnalysisReport> {
  const t0 = Date.now();
  const ctx = buildCtx(snap);
  const { kept: findings, suppressed } = applySuppressions(REPO_RULES.flatMap((rule) => rule(ctx)), snap.files);
  const limitations = [
    "Runtime behaviour: nothing was executed, so logic bugs, broken flows and performance under load are not covered.",
    "Authorization logic inside handlers (e.g. checking the record belongs to the caller) is not verified, only that some auth check exists.",
    "Infrastructure and settings outside the repo (CDN headers, database RLS changed in a dashboard, cloud IAM) are not visible.",
  ];
  let depsChecked = 0;
  if (opts.checkDependencies !== false) {
    const deps = await ruleDependencies(ctx);
    findings.push(...deps.findings);
    depsChecked = deps.checked;
    if (deps.note) limitations.push(deps.note);
  }
  if (suppressed.length) limitations.push(`${suppressed.length} finding${suppressed.length === 1 ? "" : "s"} suppressed by frankenstack-ignore comments: ${suppressed.map((f) => `${f.rule} at ${f.location}:${f.line}`).join("; ")}.`);
  if (snap.truncated) limitations.push(`Only the first ${snap.files.length} text files were analyzed (repository is very large).`);
  if (!ctx.stack.has("Node.js")) limitations.push("Most rules target JavaScript/TypeScript projects; other languages get secrets, Docker, CI and SQL checks only.");
  const report = finish(
    {
      kind: "repo", target: snap.ref.owner === "local" ? `${snap.ref.repo} (local working tree)` : `github.com/${snap.ref.owner}/${snap.ref.repo}@${snap.ref.ref}`, analyzedAt: new Date().toISOString(), durationMs: 0,
      stack: [...ctx.stack], stats: { filesAnalyzed: snap.files.length, filesSkipped: snap.skipped, apiRoutes: apiFiles(ctx).length, dependenciesChecked: depsChecked, suppressed: suppressed.length },
      findings, limitations,
    },
    ["security", "api", "database", "dependencies", "devops", "frontend"],
  );
  return { ...report, durationMs: Date.now() - t0 };
}

export async function analyzeWebsite(url: string): Promise<AnalysisReport> {
  const t0 = Date.now();
  const site = await loadSite(url);
  const findings = SITE_RULES.flatMap((rule) => rule(site));
  const report = finish(
    {
      kind: "website", target: site.url, analyzedAt: new Date().toISOString(), durationMs: 0, stack: detectSiteStack(site),
      stats: { httpStatus: site.page.status, responseMs: site.elapsedMs, htmlKb: Math.round(site.page.body.length / 1024), redirects: site.page.redirects.length },
      findings,
      limitations: [
        "Passive check of one public page: no login, no crawling, no attack traffic. Authenticated pages and APIs are not covered.",
        "Server-side code, database rules and dependencies are only visible through a repository analysis.",
        "Response time is a single measurement from FrankenStack's server region.",
      ],
    },
    ["security", "frontend", "performance"],
  );
  return { ...report, durationMs: Date.now() - t0 };
}

/** Benchmark helper: analyze an already-loaded snapshot without the dependency lookup. */
export function analyzeSnapshotForBenchmark(snap: RepoSnapshot): Promise<AnalysisReport> {
  return analyzeSnapshot(snap, { checkDependencies: false });
}
