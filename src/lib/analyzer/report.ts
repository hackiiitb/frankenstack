/** Scores findings and writes the Markdown brief an AI coding agent works from. */
import type { AnalysisReport, CategoryScore, Finding, FindingCategory, FindingSeverity } from "@/lib/analyzer/types";

const ORDER: FindingSeverity[] = ["critical", "high", "medium", "low", "info"];
const PENALTY: Record<FindingSeverity, number> = { critical: 30, high: 15, medium: 6, low: 2, info: 0 };
const TRUST = { high: 1, medium: 0.75, low: 0.4 } as const;
const WEIGHTS: Record<FindingCategory, number> = { security: 0.3, api: 0.15, database: 0.15, dependencies: 0.15, devops: 0.1, frontend: 0.1, performance: 0.05 };

export function sortFindings(findings: Finding[]): Finding[] {
  const conf = { high: 0, medium: 1, low: 2 } as const;
  return [...findings].sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || conf[a.confidence] - conf[b.confidence] || a.location.localeCompare(b.location));
}

export function scoreFindings(findings: Finding[], categories: FindingCategory[]): { score: number; categories: CategoryScore[]; verdict: AnalysisReport["verdict"] } {
  const cats: CategoryScore[] = categories.map((category) => {
    const mine = findings.filter((f) => f.category === category);
    const penalty = mine.reduce((s, f) => s + PENALTY[f.severity] * TRUST[f.confidence], 0);
    return { category, score: Math.max(0, Math.round(100 - penalty)), findings: mine.length };
  });
  const total = cats.reduce((s, c) => s + WEIGHTS[c.category], 0) || 1;
  const score = Math.round(cats.reduce((s, c) => s + c.score * WEIGHTS[c.category], 0) / total);
  const blocker = findings.some((f) => f.severity === "critical" || (f.severity === "high" && f.confidence === "high"));
  const highs = findings.filter((f) => f.severity === "high").length;
  const verdict = blocker || highs >= 3 || score < 65 ? "no-go" : score >= 85 && highs === 0 ? "go" : "conditional";
  return { score, categories: cats, verdict };
}

export function agentBrief(r: Omit<AnalysisReport, "agentBrief">): string {
  const actionable = r.findings.filter((f) => f.severity !== "info");
  const lines: string[] = [
    `# FrankenStack analysis: ${r.target}`,
    "",
    `Readiness ${r.score}/100 · ${r.verdict.toUpperCase()} · ${actionable.length} actionable finding${actionable.length === 1 ? "" : "s"} · stack: ${r.stack.join(", ") || "unknown"}`,
    "",
    "## Instructions for the coding agent",
    "",
    "- Work through the tasks in order. Critical and high items come first.",
    "- These come from static rules. Open each location and confirm the problem before editing. Findings marked confidence: low are leads, not facts; skip them if the code already handles the case and say so.",
    "- Keep each fix minimal, follow the project's existing patterns, and run the project's lint, typecheck and tests after each group.",
    "- Never paste secret values into code, commits or chat. For leaked credentials, tell the user to rotate them; rotation cannot be done from the code.",
    "",
  ];
  for (const sev of ORDER) {
    const group = r.findings.filter((f) => f.severity === sev);
    if (group.length === 0) continue;
    lines.push(`## ${sev[0]!.toUpperCase()}${sev.slice(1)} (${group.length})`, "");
    for (const f of group) {
      lines.push(`- [ ] **${f.title}**  `);
      lines.push(`  \`${f.location}${f.line ? `:${f.line}` : ""}\` · ${f.category} · confidence: ${f.confidence} · rule \`${f.rule}\`${f.reference ? ` · ${f.reference}` : ""}  `);
      if (f.evidence) lines.push(`  Evidence: \`${f.evidence.replace(/`/g, "'")}\`  `);
      lines.push(`  Why: ${f.explanation}  `, `  Fix: ${f.fix}`, "");
    }
  }
  if (r.findings.length === 0) lines.push("No findings from the rule set. That does not prove the app is secure; see Not checked.", "");
  lines.push("## Not checked", "", ...r.limitations.map((l) => `- ${l}`), "");
  return lines.join("\n");
}
