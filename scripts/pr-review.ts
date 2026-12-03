/**
 * FrankenStack pull-request review (used by action.yml).
 *   tsx scripts/pr-review.ts --dir <checkout> [--changed changed.txt] [--all] [--fail-on critical|high|medium|low|never]
 *                            [--no-deps] [--no-comment] [--dry-run]
 * Analyzes the checkout locally, keeps findings in changed files, writes the job summary,
 * updates one sticky PR comment, and exits 1 when a finding meets --fail-on.
 */
import fs from "node:fs";
import path from "node:path";
import { analyzeDirectory } from "@/lib/analyzer";
import type { AnalysisReport, Finding } from "@/lib/analyzer/types";

export const MARKER = "<!-- frankenstack-review -->";
const ORDER = ["critical", "high", "medium", "low", "info"] as const;

const args = process.argv.slice(2);
const flag = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);

export function filterToChanged(findings: Finding[], changed: string[] | null): Finding[] {
  if (!changed) return findings;
  const set = new Set(changed);
  const envAdded = changed.some((p) => /(^|\/)\.env(\.[a-z]+)?$/i.test(p));
  return findings.filter((f) => set.has(f.location) || (envAdded && f.rule.startsWith("secret.env")));
}

export function gateFails(findings: Finding[], failOn: string): boolean {
  if (failOn === "never") return false;
  const limit = ORDER.indexOf(failOn as (typeof ORDER)[number]);
  return findings.some((f) => ORDER.indexOf(f.severity) <= (limit < 0 ? 0 : limit));
}

export function renderComment(report: AnalysisReport, shown: Finding[], opts: { changedOnly: boolean; repoUrl?: string; sha?: string }): string {
  const actionable = shown.filter((f) => f.severity !== "info");
  const counts = ORDER.filter((s) => s !== "info").map((s) => [s, actionable.filter((f) => f.severity === s).length] as const).filter(([, n]) => n > 0);
  const scope = opts.changedOnly ? "in the files this PR changes" : "in the repository";
  const link = (f: Finding) => {
    const where = `${f.location}${f.line ? `:${f.line}` : ""}`;
    return opts.repoUrl && opts.sha && !f.location.startsWith("(") ? `[\`${where}\`](${opts.repoUrl}/blob/${opts.sha}/${f.location}${f.line ? `#L${f.line}` : ""})` : `\`${where}\``;
  };
  const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const lines = [MARKER, `### FrankenStack review · ${counts.length ? counts.map(([s, n]) => `${n} ${s}`).join(" · ") : `no findings ${scope}`}`, ""];
  if (actionable.length) {
    lines.push("| Severity | Where | Finding | Fix |", "| --- | --- | --- | --- |");
    for (const f of actionable.slice(0, 30)) lines.push(`| ${f.severity} | ${link(f)} | ${cell(f.title)} | ${cell(f.fix)} |`);
    if (actionable.length > 30) lines.push(`| … | | ${actionable.length - 30} more in the job summary | |`);
    lines.push("", `Low-confidence items are leads: confirm in code first. False positive? Add \`// frankenstack-ignore <rule-id>: <reason>\` above the line.`);
  } else {
    lines.push(`Nothing at medium or above ${scope}. Repository readiness: ${report.score}/100 (${report.verdict.toUpperCase()}).`);
  }
  lines.push("", "<details><summary>Agent brief (point your coding agent at this)</summary>", "", report.agentBrief, "", "</details>");
  return lines.join("\n");
}

async function main() {
  const dir = path.resolve(flag("--dir") ?? process.env.GITHUB_WORKSPACE ?? ".");
  const changedFile = flag("--changed");
  const changed = args.includes("--all") || !changedFile ? null : fs.readFileSync(changedFile, "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
  const failOn = flag("--fail-on") ?? "critical";
  const report = await analyzeDirectory(dir, { checkDependencies: !args.includes("--no-deps") });
  const shown = filterToChanged(report.findings, changed);
  const repoUrl = process.env.GITHUB_SERVER_URL && process.env.GITHUB_REPOSITORY ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}` : undefined;
  const sha = process.env.FS_HEAD_SHA || process.env.GITHUB_SHA;
  const body = renderComment(report, shown, { changedOnly: Boolean(changed), repoUrl, sha });

  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${body.replace(MARKER, "")}\n`);
  if (args.includes("--dry-run")) console.log(body);
  else if (!args.includes("--no-comment")) await upsertComment(body);

  const fails = gateFails(shown, failOn);
  console.log(`FrankenStack: ${shown.length} finding(s) ${changed ? "in changed files" : "in repository"}; gate fail-on=${failOn}: ${fails ? "FAILED" : "passed"}`);
  process.exitCode = fails ? 1 : 0;
}

async function upsertComment(_body: string): Promise<void> {
  // Implemented in task 2.
}

if (require.main === module || process.argv[1]?.endsWith("pr-review.ts")) void main();
