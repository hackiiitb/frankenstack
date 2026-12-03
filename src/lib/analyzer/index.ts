/** Public entry points: analyze a GitHub repo, a live website, or both. */
import { loadRepo } from "@/lib/analyzer/repoSource";
import { REPO_RULES, apiFiles, buildCtx } from "@/lib/analyzer/repoRules";
import { ruleDependencies } from "@/lib/analyzer/deps";
import { SITE_RULES, detectSiteStack, loadSite } from "@/lib/analyzer/siteRules";
import { agentBrief, scoreFindings, sortFindings } from "@/lib/analyzer/report";
import type { AnalysisReport, Finding } from "@/lib/analyzer/types";

export { AnalysisError } from "@/lib/analyzer/types";
export type { AnalysisReport, Finding } from "@/lib/analyzer/types";

function finish(base: Omit<AnalysisReport, "agentBrief" | "score" | "verdict" | "categories">, cats: Parameters<typeof scoreFindings>[1]): AnalysisReport {
  const findings = sortFindings(base.findings);
  const scored = scoreFindings(findings, cats);
  const partial = { ...base, findings, ...scored };
  return { ...partial, agentBrief: agentBrief(partial) };
}

export async function analyzeRepo(repo: string, opts: { githubToken?: string; checkDependencies?: boolean } = {}): Promise<AnalysisReport> {
  const t0 = Date.now();
  const snap = await loadRepo(repo, opts.githubToken);
  const ctx = buildCtx(snap);
  const findings: Finding[] = REPO_RULES.flatMap((rule) => rule(ctx));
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
  if (snap.truncated) limitations.push(`Only the first ${snap.files.length} text files were analyzed (repository is very large).`);
  if (!ctx.stack.has("Node.js")) limitations.push("Most rules target JavaScript/TypeScript projects; other languages get secrets, Docker, CI and SQL checks only.");
  const report = finish(
    {
      kind: "repo", target: `github.com/${snap.ref.owner}/${snap.ref.repo}@${snap.ref.ref}`, analyzedAt: new Date().toISOString(), durationMs: 0,
      stack: [...ctx.stack], stats: { filesAnalyzed: snap.files.length, filesSkipped: snap.skipped, apiRoutes: apiFiles(ctx).length, dependenciesChecked: depsChecked },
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
