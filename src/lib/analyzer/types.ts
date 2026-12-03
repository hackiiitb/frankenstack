/** Types for analyzing an existing SaaS from its GitHub repo or live website. */

export type FindingSeverity = "critical" | "high" | "medium" | "low" | "info";
export type FindingCategory = "security" | "api" | "database" | "devops" | "dependencies" | "frontend" | "performance";
export type Confidence = "high" | "medium" | "low";

export interface Finding {
  /** Stable rule id, e.g. `secret.stripe-live-key`. */
  rule: string;
  severity: FindingSeverity;
  category: FindingCategory;
  confidence: Confidence;
  title: string;
  /** Repo-relative file path or URL the finding points at. */
  location: string;
  line?: number;
  /** Short excerpt that triggered the rule; secrets are masked. */
  evidence?: string;
  explanation: string;
  fix: string;
  reference?: string;
}

export interface CategoryScore {
  category: FindingCategory;
  score: number;
  findings: number;
}

export interface AnalysisReport {
  kind: "repo" | "website";
  target: string;
  analyzedAt: string;
  durationMs: number;
  stack: string[];
  stats: Record<string, number>;
  score: number;
  verdict: "go" | "conditional" | "no-go";
  categories: CategoryScore[];
  findings: Finding[];
  /** Things the analyzer could not check, so the agent does not assume they passed. */
  limitations: string[];
  /** Markdown brief written for an AI coding agent: prioritized, actionable tasks. */
  agentBrief: string;
}

export class AnalysisError extends Error {
  constructor(
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}
