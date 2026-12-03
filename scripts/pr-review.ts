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

/** Changed files the security rules intentionally skip (tests, fixtures, examples). */
export function skippedChanged(changed: string[] | null): string[] {
  return (changed ?? []).filter((p) => /(^|\/)(__tests__|tests?|spec|fixtures?|mocks?|examples?|e2e)\//i.test(p) || /\.(test|spec)\.[jt]sx?$/.test(p));
}

export function renderComment(report: AnalysisReport, shown: Finding[], opts: { changedOnly: boolean; repoUrl?: string; sha?: string; skipped?: string[] }): string {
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
  if (opts.skipped?.length) lines.push("", `Not reviewed by the code rules (test, fixture or example paths): ${opts.skipped.slice(0, 10).map((p) => `\`${p}\``).join(", ")}${opts.skipped.length > 10 ? ` and ${opts.skipped.length - 10} more` : ""}.`);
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
  const body = renderComment(report, shown, { changedOnly: Boolean(changed), repoUrl, sha, skipped: skippedChanged(changed) });

  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${body.replace(MARKER, "")}\n`);
  if (args.includes("--dry-run")) console.log(body);
  else if (!args.includes("--no-comment")) await upsertComment(body);

  const fails = gateFails(shown, failOn);
  console.log(`FrankenStack: ${shown.length} finding(s) ${changed ? "in changed files" : "in repository"}; gate fail-on=${failOn}: ${fails ? "FAILED" : "passed"}`);
  process.exitCode = fails ? 1 : 0;
}

/** Creates or updates the single FrankenStack comment on the PR. Never fails the check on API errors. */
async function upsertComment(body: string): Promise<void> {
  const token = process.env.FS_GITHUB_TOKEN || process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  const api = process.env.GITHUB_API_URL ?? "https://api.github.com";
  const pr = eventPath && fs.existsSync(eventPath) ? (JSON.parse(fs.readFileSync(eventPath, "utf8")) as { pull_request?: { number?: number } }).pull_request?.number : undefined;
  if (!token || !repo || !pr) {
    console.log("FrankenStack: not a pull request (or no token); comment skipped, see the job summary.");
    return;
  }
  const headers = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "content-type": "application/json" };
  // GitHub caps comment bodies at 65,536 characters.
  const text = body.length > 65_000 ? `${body.slice(0, 64_000)}\n\n…brief truncated; see the job summary.\n\n</details>` : body;
  try {
    let existing: number | undefined;
    for (let page = 1; page <= 5 && !existing; page++) {
      const res = await fetch(`${api}/repos/${repo}/issues/${pr}/comments?per_page=100&page=${page}`, { headers });
      if (!res.ok) throw new Error(`list comments: HTTP ${res.status}`);
      const list = (await res.json()) as Array<{ id: number; body?: string }>;
      existing = list.find((c) => c.body?.startsWith(MARKER))?.id;
      if (list.length < 100) break;
    }
    const res = existing
      ? await fetch(`${api}/repos/${repo}/issues/comments/${existing}`, { method: "PATCH", headers, body: JSON.stringify({ body: text }) })
      : await fetch(`${api}/repos/${repo}/issues/${pr}/comments`, { method: "POST", headers, body: JSON.stringify({ body: text }) });
    if (!res.ok) throw new Error(`${existing ? "update" : "create"} comment: HTTP ${res.status}`);
    console.log(`FrankenStack: ${existing ? "updated" : "posted"} the review comment on PR #${pr}.`);
  } catch (e) {
    // Forked PRs get a read-only token; the summary still has the full review.
    console.log(`::warning::FrankenStack could not post the PR comment (${e instanceof Error ? e.message : "error"}). The job summary has the full review.`);
  }
}

if (require.main === module || process.argv[1]?.endsWith("pr-review.ts")) void main();
