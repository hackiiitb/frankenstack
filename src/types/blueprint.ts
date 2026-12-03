/**
 * FrankenStack core domain model.
 *
 * Every organ (Design, API, Database, Security, DevOps) reads from and writes to
 * a single `ProjectBlueprint`. Anything derived (scores, findings, generated code,
 * cost estimates) is computed from the blueprint and never stored on it.
 */

export const BLUEPRINT_SCHEMA_VERSION = 1 as const;

/* ------------------------------------------------------------------ */
/* Stack                                                               */
/* ------------------------------------------------------------------ */

export type DatabaseEngine = "postgresql" | "supabase";

export interface StackPreferences {
  /** Next.js App Router is the fixed frontend/backend runtime. */
  framework: "nextjs";
  database: DatabaseEngine;
  docker: boolean;
  /** When false, the deploy target is Vercel + managed Postgres. */
  aws: boolean;
}

export type DeployTarget = "aws" | "vercel";

/* ------------------------------------------------------------------ */
/* Design                                                              */
/* ------------------------------------------------------------------ */

export type FontPairing =
  | "inter-jetbrains"
  | "space-grotesk-inter"
  | "ibm-plex"
  | "manrope-fira"
  | "fraunces-inter";

export interface DesignTokens {
  primary: string;
  accent: string;
  surface: string;
  surfaceAlt: string;
  foreground: string;
  muted: string;
  border: string;
  /** Border radius in px. */
  radius: number;
  fontPairing: FontPairing;
}

export type ColorTokenKey = Exclude<keyof DesignTokens, "radius" | "fontPairing">;

/* ------------------------------------------------------------------ */
/* Database                                                            */
/* ------------------------------------------------------------------ */

export type ColumnType =
  | "uuid"
  | "text"
  | "varchar"
  | "integer"
  | "bigint"
  | "numeric"
  | "boolean"
  | "timestamptz"
  | "date"
  | "jsonb";

export const COLUMN_TYPES: readonly ColumnType[] = [
  "uuid",
  "text",
  "varchar",
  "integer",
  "bigint",
  "numeric",
  "boolean",
  "timestamptz",
  "date",
  "jsonb",
] as const;

export type OnDeleteAction = "cascade" | "restrict" | "set null";

export interface ColumnReference {
  /** Table name; may be schema-qualified (e.g. `auth.users`). */
  table: string;
  column: string;
  onDelete: OnDeleteAction;
}

export interface Column {
  name: string;
  type: ColumnType;
  nullable: boolean;
  primaryKey?: boolean;
  unique?: boolean;
  /** Raw SQL default expression, e.g. `now()` or `'draft'`. */
  default?: string;
  references?: ColumnReference;
  /** Personally identifiable or protected health information. */
  sensitive?: boolean;
}

export interface IndexDef {
  name: string;
  columns: string[];
  unique?: boolean;
}

export type DataSensitivity = "public" | "internal" | "confidential" | "pii" | "phi";

export interface Table {
  name: string;
  description: string;
  columns: Column[];
  indexes: IndexDef[];
  rlsEnabled: boolean;
  /** Has an `org_id` tenant column that RLS policies key on. */
  tenantScoped: boolean;
  /** Rows in the simulated production snapshot. */
  estimatedRows: number;
  sensitivity: DataSensitivity;
  /** System tables (organizations, memberships, users, audit) are not exposed as CRUD APIs. */
  system?: boolean;
}

/* ------------------------------------------------------------------ */
/* Migrations                                                          */
/* ------------------------------------------------------------------ */

export type MigrationKind =
  | "add_column_not_null_no_default"
  | "add_column_volatile_default"
  | "add_column_nullable"
  | "drop_column"
  | "create_index"
  | "create_index_concurrently"
  | "rename_column"
  | "change_column_type"
  | "add_foreign_key"
  | "add_unique_constraint";

export type MigrationStrategy = "naive" | "zero-downtime";
export type MigrationStatus = "pending" | "applied";

export interface MigrationProposal {
  id: string;
  kind: MigrationKind;
  label: string;
  table: string;
  /** Target column (new column name for add_*, existing column otherwise). */
  column: string;
  columnType?: ColumnType;
  defaultValue?: string;
  newName?: string;
  indexColumns?: string[];
  referencesTable?: string;
  strategy: MigrationStrategy;
  status: MigrationStatus;
  createdAt: string;
  appliedAt?: string;
}

export type LockRisk = "safe" | "warning" | "downtime";

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

export interface ApiResource {
  id: string;
  /** `crud` maps to a table; `agent` is an LLM-backed action endpoint. */
  kind: "crud" | "agent";
  name: string;
  entity?: string;
  path: string;
  methods: HttpMethod[];
  /** GET handlers may be called without a session. */
  publicRead: boolean;
  /** POST/PATCH/DELETE handlers require an authenticated session. */
  authMutations: boolean;
  zodValidation: boolean;
  rateLimited: boolean;
  readRoles: string[];
  writeRoles: string[];
  /** Agent endpoints only: user input is sanitized and isolated from the system prompt. */
  promptGuard: boolean;
  description: string;
  /** Imported routes: the real file this resource came from. */
  sourceFile?: string;
}

export interface SecurityHeaders {
  csp: boolean;
  hsts: boolean;
  frameOptions: boolean;
  contentTypeOptions: boolean;
  referrerPolicy: boolean;
}

export interface ApiSettings {
  rbac: boolean;
  corsOrigins: string[];
  rateLimitPerMinute: number;
  securityHeaders: SecurityHeaders;
  edgeMiddleware: boolean;
  cacheLayer: boolean;
}

export interface ApiDefinition {
  settings: ApiSettings;
  resources: ApiResource[];
}

/* ------------------------------------------------------------------ */
/* Environment & AI                                                    */
/* ------------------------------------------------------------------ */

export interface EnvVar {
  key: string;
  description: string;
  secret: boolean;
  /** The value is inlined in `src/lib/env.ts` instead of read from `process.env`. */
  hardcoded: boolean;
  required: boolean;
  exampleValue: string;
}

export type AiProvider = "none" | "openai" | "anthropic";

export interface AiConfig {
  enabled: boolean;
  provider: AiProvider;
  model: string;
  maxInputChars: number;
}

/* ------------------------------------------------------------------ */
/* DevOps / FinOps                                                     */
/* ------------------------------------------------------------------ */

export type ComputeKind = "fargate" | "ec2";
export type InstanceSize = "small" | "medium" | "large";
export type DbInstanceClass = "db.t4g.micro" | "db.t4g.small" | "db.t4g.medium" | "db.r6g.large";
export type AwsRegion =
  | "us-east-1"
  | "us-west-2"
  | "eu-west-1"
  | "eu-central-1"
  | "ap-south-1"
  | "ap-southeast-1";

export interface CiPipeline {
  lint: boolean;
  typecheck: boolean;
  test: boolean;
  securityScan: boolean;
}

export interface DevOpsConfig {
  dockerMultiStage: boolean;
  dockerNonRoot: boolean;
  healthcheck: boolean;
  ci: CiPipeline;
  region: AwsRegion;
  compute: ComputeKind;
  instanceSize: InstanceSize;
  dbInstance: DbInstanceClass;
  multiAz: boolean;
  backupsEnabled: boolean;
  backupRetentionDays: number;
  monthlyBudgetUsd: number;
  budgetAlarm: boolean;
  idleAutoStop: boolean;
  stagingEnvironment: boolean;
  /** Hours per week the staging environment must be up when the idle guard is on. */
  stagingActiveHoursPerWeek: number;
  /** Production traffic, millions of requests per month. */
  monthlyRequestsMillions: number;
}

/* ------------------------------------------------------------------ */
/* Blueprint                                                           */
/* ------------------------------------------------------------------ */

export type PresetId = "invoiceflow" | "carevault" | "supportpilot";

/** Present when the blueprint was reconstructed from a real repository. */
export interface ImportSummary {
  source: string;
  importedAt: string;
  tables: number;
  columns: number;
  routes: number;
  agentRoutes: number;
  envVars: number;
  sqlFiles: number;
  /** Things that could not be imported, in plain words. */
  skipped: string[];
}

export interface ProjectBlueprint {
  schemaVersion: typeof BLUEPRINT_SCHEMA_VERSION;
  id: string;
  name: string;
  slug: string;
  tagline: string;
  prompt: string;
  domain: string;
  presetId: PresetId | null;
  appUrl: string;
  multiTenant: boolean;
  stack: StackPreferences;
  design: DesignTokens;
  roles: string[];
  tables: Table[];
  api: ApiDefinition;
  env: EnvVar[];
  ai: AiConfig;
  devops: DevOpsConfig;
  migrations: MigrationProposal[];
  importSummary?: ImportSummary;
  /** Incremented on every mutation. */
  revision: number;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------------------------------------------ */
/* Security                                                            */
/* ------------------------------------------------------------------ */

export type SecurityCheckId =
  | "missing-rls"
  | "unauth-mutation"
  | "missing-zod"
  | "wildcard-cors"
  | "hardcoded-secret"
  | "missing-rate-limit"
  | "prompt-injection"
  | "missing-security-headers";

export type Severity = "critical" | "high" | "medium" | "low";

export interface SecurityFinding {
  /** Stable id: `<checkId>:<subject>`. */
  id: string;
  checkId: SecurityCheckId;
  severity: Severity;
  title: string;
  /** File path or `public.<table>` the finding applies to. */
  target: string;
  targetKind: "table" | "file" | "config";
  /** Table name, resource id, env key, or `settings` that the patch mutates. */
  subject: string;
  explanation: string;
  impact: string;
  remediation: string;
  reference: string;
}

export interface SecurityCheckSummary {
  id: SecurityCheckId;
  title: string;
  description: string;
  reference: string;
  passed: boolean;
  findingCount: number;
}

export interface SecurityScanResult {
  findings: SecurityFinding[];
  checks: SecurityCheckSummary[];
  score: number;
  counts: Record<Severity, number>;
}

/* ------------------------------------------------------------------ */
/* Audit chain                                                         */
/* ------------------------------------------------------------------ */

export type AuditCategory =
  | "generate"
  | "preset"
  | "design"
  | "api"
  | "database"
  | "security"
  | "devops"
  | "system";

export interface AuditEntry {
  index: number;
  timestamp: string;
  category: AuditCategory;
  action: string;
  detail: string;
  /** SHA-256 of the canonical blueprint after this action. */
  payloadDigest: string;
  prevHash: string;
  hash: string;
}

export type AuditEntryStatus = "ok" | "hash-mismatch" | "link-broken";

export interface ChainVerification {
  valid: boolean;
  checkedAt: string;
  /** Index of the first entry that failed verification. */
  brokenIndex: number | null;
  results: Array<{
    index: number;
    status: AuditEntryStatus;
    storedHash: string;
    recomputedHash: string;
  }>;
}

/* ------------------------------------------------------------------ */
/* Readiness                                                           */
/* ------------------------------------------------------------------ */

export type ReadinessCategoryKey = "design" | "api" | "database" | "security" | "devops";

export interface ScoreCheck {
  id: string;
  label: string;
  /** 0..1 partial credit. */
  value: number;
  weight: number;
  detail: string;
}

export interface CategoryScore {
  key: ReadinessCategoryKey;
  label: string;
  /** Fraction of the overall score, e.g. 0.3 for Security. */
  weight: number;
  score: number;
  checks: ScoreCheck[];
}

export type ReadinessVerdict = "go" | "conditional" | "no-go";

export interface ReadinessReport {
  overall: number;
  categories: CategoryScore[];
  verdict: ReadinessVerdict;
  headline: string;
  blockers: string[];
  risks: string[];
  strengths: string[];
}

/* ------------------------------------------------------------------ */
/* Generated files                                                     */
/* ------------------------------------------------------------------ */

export type FileOrgan = "design" | "api" | "database" | "security" | "devops" | "docs";

export type FileLanguage =
  | "ts"
  | "tsx"
  | "sql"
  | "yaml"
  | "hcl"
  | "dockerfile"
  | "md"
  | "json"
  | "css"
  | "text";

export interface GeneratedFile {
  path: string;
  content: string;
  language: FileLanguage;
  organ: FileOrgan;
}
