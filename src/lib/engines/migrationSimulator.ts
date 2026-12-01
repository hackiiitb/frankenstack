/**
 * Migration Time-Travel dry-run simulator.
 *
 * Models PostgreSQL 14+ lock behaviour for common DDL against a simulated
 * production snapshot (row count, table size, write/read throughput derived
 * from the blueprint). Outputs a lock-risk rating, affected rows, estimated
 * lock duration, blocked queries and a zero-downtime rewrite.
 */
import type {
  Column,
  ColumnType,
  LockRisk,
  MigrationKind,
  MigrationProposal,
  ProjectBlueprint,
  Table,
} from "@/types/blueprint";
import { round, shortHash, toSqlIdentifier } from "@/lib/utils";

export interface MigrationKindSpec {
  kind: MigrationKind;
  label: string;
  description: string;
  /** Which form inputs the proposal needs. */
  fields: Array<"newColumn" | "existingColumn" | "type" | "default" | "newName" | "reference">;
}

export const MIGRATION_KINDS: MigrationKindSpec[] = [
  { kind: "add_column_not_null_no_default", label: "Add NOT NULL column without default", description: "ALTER TABLE ... ADD COLUMN x NOT NULL on a populated table.", fields: ["newColumn", "type"] },
  { kind: "add_column_volatile_default", label: "Add column with volatile default", description: "A default like gen_random_uuid() or clock_timestamp() forces a full table rewrite.", fields: ["newColumn", "type", "default"] },
  { kind: "add_column_nullable", label: "Add nullable column", description: "Catalog-only change. Constant defaults are also catalog-only on PG 11+.", fields: ["newColumn", "type"] },
  { kind: "drop_column", label: "Drop legacy column", description: "Fast catalog change that breaks app instances still reading the column.", fields: ["existingColumn"] },
  { kind: "create_index", label: "Add index (blocking)", description: "CREATE INDEX holds a SHARE lock that blocks writes for the whole build.", fields: ["existingColumn"] },
  { kind: "create_index_concurrently", label: "Add concurrent index", description: "CREATE INDEX CONCURRENTLY builds without blocking writes.", fields: ["existingColumn"] },
  { kind: "rename_column", label: "Rename column", description: "Instant in the catalog, breaks every deployed query that uses the old name.", fields: ["existingColumn", "newName"] },
  { kind: "change_column_type", label: "Change column type", description: "Most type changes rewrite the table and rebuild its indexes.", fields: ["existingColumn", "type"] },
  { kind: "add_foreign_key", label: "Add foreign key", description: "Validates every row while blocking writes on both tables.", fields: ["existingColumn", "reference"] },
  { kind: "add_unique_constraint", label: "Add unique constraint", description: "Builds a unique index under ACCESS EXCLUSIVE, blocking reads and writes.", fields: ["existingColumn"] },
];

export function getKindSpec(kind: MigrationKind): MigrationKindSpec {
  const spec = MIGRATION_KINDS.find((k) => k.kind === kind);
  if (!spec) throw new Error(`Unknown migration kind: ${kind}`);
  return spec;
}

const TYPE_BYTES: Record<ColumnType, number> = {
  uuid: 16, text: 48, varchar: 24, integer: 4, bigint: 8,
  numeric: 12, boolean: 1, timestamptz: 8, date: 4, jsonb: 160,
};

/** Heap tuple header (23 bytes, aligned to 24) plus the 4-byte item pointer. */
const TUPLE_OVERHEAD = 28;

export function estimateRowBytes(table: Table): number {
  return TUPLE_OVERHEAD + table.columns.reduce((sum, c) => sum + TYPE_BYTES[c.type], 0);
}

export interface ProductionSnapshot {
  table: string;
  rows: number;
  avgRowBytes: number;
  sizeMb: number;
  /** Peak writes per second hitting this table. */
  writesPerSecond: number;
  /** Peak reads per second hitting this table. */
  readsPerSecond: number;
  /** Tables with a foreign key pointing at this table. */
  referencedBy: string[];
}

const SECONDS_PER_MONTH = 30 * 24 * 3600;
const PEAK_FACTOR = 3;

export function buildSnapshot(bp: ProjectBlueprint, tableName: string): ProductionSnapshot {
  const table = bp.tables.find((t) => t.name === tableName);
  const rows = table?.estimatedRows ?? 0;
  const avgRowBytes = table ? estimateRowBytes(table) : 64;
  const totalRows = bp.tables.reduce((s, t) => s + t.estimatedRows, 0) || 1;
  const share = rows / totalRows;
  const avgRps = (bp.devops.monthlyRequestsMillions * 1_000_000) / SECONDS_PER_MONTH;
  // Roughly 1 in 5 requests writes; each request touches ~2 tables.
  const writes = Math.max(0.2, avgRps * PEAK_FACTOR * 0.2 * 2 * share);
  const reads = Math.max(1, avgRps * PEAK_FACTOR * 0.8 * 2 * share);
  const referencedBy = bp.tables
    .filter((t) => t.name !== tableName && t.columns.some((c) => c.references?.table === tableName))
    .map((t) => t.name);
  return {
    table: tableName,
    rows,
    avgRowBytes,
    // 1.25x for page fill factor and TOAST overhead.
    sizeMb: round((rows * avgRowBytes * 1.25) / (1024 * 1024), 1),
    writesPerSecond: round(writes, 1),
    readsPerSecond: round(reads, 1),
    referencedBy,
  };
}

/* Throughput assumptions for a gp3-backed db.t4g/r6g instance. */
const REWRITE_MB_PER_SEC = 60;
const INDEX_BUILD_MB_PER_SEC = 40;
const VALIDATE_SCAN_MB_PER_SEC = 120;
const CATALOG_LOCK_SECONDS = 0.02;

export interface SafeStep {
  title: string;
  sql: string;
  note: string;
}

export interface MigrationSimulation {
  proposalId: string;
  kind: MigrationKind;
  label: string;
  table: string;
  strategy: MigrationProposal["strategy"];
  /** Risk of running the naive statement as written. */
  naiveRisk: LockRisk;
  /** Risk given the proposal's chosen strategy. */
  effectiveRisk: LockRisk;
  lockMode: string;
  blocksReads: boolean;
  blocksWrites: boolean;
  rewritesTable: boolean;
  failsOnExistingRows: boolean;
  appCompatRisk: boolean;
  affectedRows: number;
  estimatedLockSeconds: number;
  blockedQueriesEstimate: number;
  headline: string;
  explanation: string[];
  naiveSql: string;
  safeSteps: SafeStep[];
  snapshot: ProductionSnapshot;
}

function ident(name: string): string {
  return toSqlIdentifier(name);
}

/** Strips statement terminators and comments from a user-supplied default expression. */
export function sanitizeDefault(value: string | undefined): string {
  if (!value) return "";
  return value.replace(/;|--|\/\*|\*\//g, "").trim().slice(0, 120);
}

export function indexNameFor(table: string, columns: string[]): string {
  return `${ident(table)}_${columns.map(ident).join("_")}_idx`.slice(0, 63);
}

function sqlType(type: ColumnType | undefined): string {
  return type ?? "text";
}

const LOCK_GUARD = "SET lock_timeout = '3s';\nSET statement_timeout = '15min';";

function formatSeconds(seconds: number): string {
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  if (seconds < 120) return `${round(seconds, 1)} s`;
  return `${round(seconds / 60, 1)} min`;
}

export function naiveSqlFor(p: MigrationProposal): string {
  const t = ident(p.table);
  const c = ident(p.column);
  const cols = (p.indexColumns?.length ? p.indexColumns : [p.column]).map(ident);
  const def = sanitizeDefault(p.defaultValue);
  switch (p.kind) {
    case "add_column_not_null_no_default":
      return `ALTER TABLE ${t} ADD COLUMN ${c} ${sqlType(p.columnType)} NOT NULL;`;
    case "add_column_volatile_default":
      return `ALTER TABLE ${t} ADD COLUMN ${c} ${sqlType(p.columnType)} NOT NULL DEFAULT ${def || "gen_random_uuid()"};`;
    case "add_column_nullable":
      return `ALTER TABLE ${t} ADD COLUMN ${c} ${sqlType(p.columnType)}${def ? ` DEFAULT ${def}` : ""};`;
    case "drop_column":
      return `ALTER TABLE ${t} DROP COLUMN ${c};`;
    case "create_index":
      return `CREATE INDEX ${indexNameFor(p.table, cols)} ON ${t} (${cols.join(", ")});`;
    case "create_index_concurrently":
      return `CREATE INDEX CONCURRENTLY ${indexNameFor(p.table, cols)} ON ${t} (${cols.join(", ")});`;
    case "rename_column":
      return `ALTER TABLE ${t} RENAME COLUMN ${c} TO ${ident(p.newName ?? `${p.column}_new`)};`;
    case "change_column_type":
      return `ALTER TABLE ${t} ALTER COLUMN ${c} TYPE ${sqlType(p.columnType)} USING ${c}::${sqlType(p.columnType)};`;
    case "add_foreign_key": {
      const ref = ident(p.referencesTable ?? "users");
      return `ALTER TABLE ${t} ADD CONSTRAINT ${t}_${c}_fkey FOREIGN KEY (${c}) REFERENCES ${ref} (id);`;
    }
    case "add_unique_constraint":
      return `ALTER TABLE ${t} ADD CONSTRAINT ${t}_${c}_key UNIQUE (${c});`;
  }
}

export function safeStepsFor(p: MigrationProposal): SafeStep[] {
  const t = ident(p.table);
  const c = ident(p.column);
  const type = sqlType(p.columnType);
  const cols = (p.indexColumns?.length ? p.indexColumns : [p.column]).map(ident);
  const idx = indexNameFor(p.table, cols);
  const def = sanitizeDefault(p.defaultValue);
  const backfill = (expr: string) =>
    `-- Run repeatedly from a worker until 0 rows are updated.\nUPDATE ${t} SET ${c} = ${expr}\nWHERE id IN (\n  SELECT id FROM ${t} WHERE ${c} IS NULL LIMIT 5000\n  FOR UPDATE SKIP LOCKED\n);`;

  switch (p.kind) {
    case "add_column_not_null_no_default":
      return [
        { title: "Add the column as nullable", sql: `${LOCK_GUARD}\nALTER TABLE ${t} ADD COLUMN ${c} ${type};`, note: "Catalog-only. lock_timeout stops it from queueing behind long transactions." },
        { title: "Ship code that writes the column", sql: "-- Deploy application code that sets the column on every INSERT/UPDATE.", note: "New rows stop arriving with NULLs." },
        { title: "Backfill in batches", sql: backfill(def || "/* derived value */ NULL"), note: "Small batches keep row locks short and replication lag low." },
        { title: "Add a NOT VALID check constraint", sql: `${LOCK_GUARD}\nALTER TABLE ${t} ADD CONSTRAINT ${t}_${c}_not_null CHECK (${c} IS NOT NULL) NOT VALID;`, note: "Enforced for new writes without scanning existing rows." },
        { title: "Validate without blocking writes", sql: `ALTER TABLE ${t} VALIDATE CONSTRAINT ${t}_${c}_not_null;`, note: "Takes SHARE UPDATE EXCLUSIVE, so reads and writes continue." },
        { title: "Promote to NOT NULL and drop the check", sql: `${LOCK_GUARD}\nALTER TABLE ${t} ALTER COLUMN ${c} SET NOT NULL;\nALTER TABLE ${t} DROP CONSTRAINT ${t}_${c}_not_null;`, note: "PG 12+ uses the validated constraint and skips the full scan." },
      ];
    case "add_column_volatile_default":
      return [
        { title: "Add the column without a default", sql: `${LOCK_GUARD}\nALTER TABLE ${t} ADD COLUMN ${c} ${type};`, note: "No rewrite. Existing rows read NULL." },
        { title: "Set the default for new rows only", sql: `ALTER TABLE ${t} ALTER COLUMN ${c} SET DEFAULT ${def || "gen_random_uuid()"};`, note: "Changing a default never rewrites existing rows." },
        { title: "Backfill existing rows in batches", sql: backfill(def || "gen_random_uuid()"), note: "Spreads the write volume over minutes instead of one locked rewrite." },
        { title: "Enforce NOT NULL safely", sql: `ALTER TABLE ${t} ADD CONSTRAINT ${t}_${c}_not_null CHECK (${c} IS NOT NULL) NOT VALID;\nALTER TABLE ${t} VALIDATE CONSTRAINT ${t}_${c}_not_null;\nALTER TABLE ${t} ALTER COLUMN ${c} SET NOT NULL;\nALTER TABLE ${t} DROP CONSTRAINT ${t}_${c}_not_null;`, note: "Same NOT VALID → VALIDATE pattern as a NOT NULL add." },
      ];
    case "add_column_nullable":
      return [
        { title: "Add the column with a lock timeout", sql: `${LOCK_GUARD}\nALTER TABLE ${t} ADD COLUMN ${c} ${type}${def ? ` DEFAULT ${def}` : ""};`, note: "Already safe. The timeout prevents a lock queue pile-up if a long transaction holds the table." },
      ];
    case "drop_column":
      return [
        { title: "Stop reading and writing the column", sql: "-- Remove the column from SELECT lists, ORM models and Zod schemas. Deploy.", note: "Old instances keep working because the column still exists." },
        { title: "Wait one full deploy cycle", sql: "-- Confirm no running instance references the column (pg_stat_statements).", note: "Covers rollbacks and long-lived workers." },
        { title: "Drop with a lock timeout", sql: `${LOCK_GUARD}\nALTER TABLE ${t} DROP COLUMN IF EXISTS ${c};`, note: "Catalog-only. Space is reclaimed by later VACUUM / rewrites." },
      ];
    case "create_index":
    case "create_index_concurrently":
      return [
        { title: "Build the index concurrently", sql: `-- Must run outside a transaction block.\nSET statement_timeout = 0;\nCREATE INDEX CONCURRENTLY IF NOT EXISTS ${idx} ON ${t} (${cols.join(", ")});`, note: "SHARE UPDATE EXCLUSIVE lock: reads and writes continue during the build." },
        { title: "Check for an INVALID leftover", sql: `SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid AND indrelid = '${t}'::regclass;\n-- If listed: DROP INDEX CONCURRENTLY ${idx}; then retry.`, note: "A failed concurrent build leaves an invalid index that still slows writes." },
      ];
    case "rename_column": {
      const n = ident(p.newName ?? `${p.column}_new`);
      return [
        { title: "Add the new column", sql: `${LOCK_GUARD}\nALTER TABLE ${t} ADD COLUMN ${n} ${type};`, note: "Expand phase. Both names exist." },
        { title: "Dual-write with a trigger", sql: `CREATE OR REPLACE FUNCTION ${t}_${n}_sync() RETURNS trigger LANGUAGE plpgsql AS $$\nBEGIN\n  NEW.${n} := COALESCE(NEW.${n}, NEW.${c});\n  NEW.${c} := COALESCE(NEW.${c}, NEW.${n});\n  RETURN NEW;\nEND $$;\nCREATE TRIGGER ${t}_${n}_sync BEFORE INSERT OR UPDATE ON ${t}\n  FOR EACH ROW EXECUTE FUNCTION ${t}_${n}_sync();`, note: "Old and new code see consistent values." },
        { title: "Backfill in batches", sql: `UPDATE ${t} SET ${n} = ${c}\nWHERE id IN (SELECT id FROM ${t} WHERE ${n} IS NULL AND ${c} IS NOT NULL LIMIT 5000);`, note: "Repeat until 0 rows." },
        { title: "Switch reads, then contract", sql: `-- Deploy code that only uses ${n}.\nDROP TRIGGER ${t}_${n}_sync ON ${t};\nDROP FUNCTION ${t}_${n}_sync();\n${LOCK_GUARD}\nALTER TABLE ${t} DROP COLUMN ${c};`, note: "Contract phase after every instance runs the new code." },
      ];
    }
    case "change_column_type": {
      const n = ident(`${p.column}_v2`);
      return [
        { title: "Add a shadow column with the new type", sql: `${LOCK_GUARD}\nALTER TABLE ${t} ADD COLUMN ${n} ${type};`, note: "Catalog-only." },
        { title: "Keep it in sync", sql: `CREATE OR REPLACE FUNCTION ${t}_${n}_sync() RETURNS trigger LANGUAGE plpgsql AS $$\nBEGIN\n  NEW.${n} := NEW.${c}::${type};\n  RETURN NEW;\nEND $$;\nCREATE TRIGGER ${t}_${n}_sync BEFORE INSERT OR UPDATE ON ${t}\n  FOR EACH ROW EXECUTE FUNCTION ${t}_${n}_sync();`, note: "New writes populate both columns." },
        { title: "Backfill in batches", sql: `UPDATE ${t} SET ${n} = ${c}::${type}\nWHERE id IN (SELECT id FROM ${t} WHERE ${n} IS NULL AND ${c} IS NOT NULL LIMIT 5000);`, note: "Repeat until 0 rows. Rebuild any indexes on the new column CONCURRENTLY." },
        { title: "Swap names in one short transaction", sql: `BEGIN;\n${LOCK_GUARD}\nDROP TRIGGER ${t}_${n}_sync ON ${t};\nALTER TABLE ${t} RENAME COLUMN ${c} TO ${c}_old;\nALTER TABLE ${t} RENAME COLUMN ${n} TO ${c};\nCOMMIT;\n-- Later: ALTER TABLE ${t} DROP COLUMN ${c}_old;`, note: "Catalog-only renames. Lock held for milliseconds." },
      ];
    }
    case "add_foreign_key": {
      const ref = ident(p.referencesTable ?? "users");
      return [
        { title: "Index the referencing column first", sql: `CREATE INDEX CONCURRENTLY IF NOT EXISTS ${indexNameFor(p.table, [p.column])} ON ${t} (${c});`, note: "Without it, every DELETE on the parent scans this table." },
        { title: "Add the constraint as NOT VALID", sql: `${LOCK_GUARD}\nALTER TABLE ${t} ADD CONSTRAINT ${t}_${c}_fkey\n  FOREIGN KEY (${c}) REFERENCES ${ref} (id) NOT VALID;`, note: "Enforced for new rows. No scan of existing rows." },
        { title: "Validate separately", sql: `ALTER TABLE ${t} VALIDATE CONSTRAINT ${t}_${c}_fkey;`, note: "SHARE UPDATE EXCLUSIVE on the child, ROW SHARE on the parent: writes keep flowing." },
      ];
    }
    case "add_unique_constraint":
      return [
        { title: "Build a unique index concurrently", sql: `CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS ${t}_${c}_key ON ${t} (${c});`, note: "Fails fast if duplicates exist. Clean them first." },
        { title: "Attach it as a constraint", sql: `${LOCK_GUARD}\nALTER TABLE ${t} ADD CONSTRAINT ${t}_${c}_key UNIQUE USING INDEX ${t}_${c}_key;`, note: "Catalog-only once the index exists." },
      ];
  }
}

interface LockAnalysis {
  lockMode: string;
  blocksReads: boolean;
  blocksWrites: boolean;
  rewritesTable: boolean;
  failsOnExistingRows: boolean;
  appCompatRisk: boolean;
  lockSeconds: number;
  affectedRows: number;
  explanation: string[];
}

function analyzeNaive(p: MigrationProposal, snap: ProductionSnapshot): LockAnalysis {
  const rows = snap.rows;
  const rewrite = snap.sizeMb / REWRITE_MB_PER_SEC;
  const build = snap.sizeMb / INDEX_BUILD_MB_PER_SEC;
  const scan = snap.sizeMb / VALIDATE_SCAN_MB_PER_SEC;
  const base = { blocksReads: false, blocksWrites: false, rewritesTable: false, failsOnExistingRows: false, appCompatRisk: false };

  switch (p.kind) {
    case "add_column_not_null_no_default":
      if (rows === 0) {
        return { ...base, lockMode: "ACCESS EXCLUSIVE", blocksReads: true, blocksWrites: true, lockSeconds: CATALOG_LOCK_SECONDS, affectedRows: 0, explanation: ["The table is empty, so the NOT NULL add succeeds instantly."] };
      }
      return { ...base, lockMode: "ACCESS EXCLUSIVE", blocksReads: true, blocksWrites: true, failsOnExistingRows: true, lockSeconds: CATALOG_LOCK_SECONDS + scan, affectedRows: rows,
        explanation: [
          `Every one of the ${rows.toLocaleString("en-US")} existing rows would hold NULL, so PostgreSQL aborts with "column contains null values".`,
          "The deploy fails mid-pipeline. While the statement waits for its ACCESS EXCLUSIVE lock, every later query on the table queues behind it.",
        ] };
    case "add_column_volatile_default":
      return { ...base, lockMode: "ACCESS EXCLUSIVE", blocksReads: true, blocksWrites: true, rewritesTable: true, lockSeconds: rewrite, affectedRows: rows,
        explanation: [
          "A volatile default is evaluated per row, so PostgreSQL rewrites the entire heap and every index.",
          `The rewrite holds ACCESS EXCLUSIVE for about ${formatSeconds(rewrite)}: no reads, no writes.`,
        ] };
    case "add_column_nullable":
      return { ...base, lockMode: "ACCESS EXCLUSIVE (catalog only)", blocksReads: true, blocksWrites: true, lockSeconds: CATALOG_LOCK_SECONDS, affectedRows: 0,
        explanation: ["Only the catalog changes; no rows are touched.", "Still set lock_timeout so the brief lock cannot queue behind a long-running transaction."] };
    case "drop_column":
      return { ...base, lockMode: "ACCESS EXCLUSIVE (catalog only)", blocksReads: true, blocksWrites: true, appCompatRisk: true, lockSeconds: CATALOG_LOCK_SECONDS, affectedRows: 0,
        explanation: ["The drop itself is instant, but running app instances that SELECT or INSERT the column start throwing errors immediately.", "Rolling deploys guarantee a window where old code meets the new schema."] };
    case "create_index":
      return { ...base, lockMode: "SHARE", blocksWrites: true, lockSeconds: build, affectedRows: rows,
        explanation: [`CREATE INDEX holds a SHARE lock for the whole build (≈ ${formatSeconds(build)} over ${snap.sizeMb} MB).`, "Reads continue, but every INSERT, UPDATE and DELETE on the table blocks until the build finishes."] };
    case "create_index_concurrently":
      return { ...base, lockMode: "SHARE UPDATE EXCLUSIVE", lockSeconds: 0, affectedRows: rows,
        explanation: ["CONCURRENTLY scans the table twice but never blocks reads or writes.", "Run it outside a transaction and check for an INVALID index if it fails."] };
    case "rename_column":
      return { ...base, lockMode: "ACCESS EXCLUSIVE (catalog only)", blocksReads: true, blocksWrites: true, appCompatRisk: true, lockSeconds: CATALOG_LOCK_SECONDS, affectedRows: 0,
        explanation: ["The rename is instant in the catalog.", "Every deployed query, ORM model and API schema that uses the old name fails until the new code is fully rolled out."] };
    case "change_column_type":
      return { ...base, lockMode: "ACCESS EXCLUSIVE", blocksReads: true, blocksWrites: true, rewritesTable: true, lockSeconds: rewrite * 1.5, affectedRows: rows,
        explanation: ["Changing the type rewrites every row and rebuilds every index on the table.", `ACCESS EXCLUSIVE for ≈ ${formatSeconds(rewrite * 1.5)}: the table is fully unavailable.`] };
    case "add_foreign_key":
      return { ...base, lockMode: "SHARE ROW EXCLUSIVE (both tables)", blocksWrites: true, lockSeconds: scan, affectedRows: rows,
        explanation: [`Validating ${rows.toLocaleString("en-US")} rows takes ≈ ${formatSeconds(scan)} while writes to both ${p.table} and ${p.referencesTable ?? "the parent"} are blocked.`] };
    case "add_unique_constraint":
      return { ...base, lockMode: "ACCESS EXCLUSIVE", blocksReads: true, blocksWrites: true, lockSeconds: build, affectedRows: rows,
        explanation: [`ADD CONSTRAINT UNIQUE builds its index while holding ACCESS EXCLUSIVE for ≈ ${formatSeconds(build)}.`] };
  }
}

export function classifyRisk(a: Pick<LockAnalysis, "failsOnExistingRows" | "blocksReads" | "blocksWrites" | "lockSeconds" | "appCompatRisk">): LockRisk {
  if (a.failsOnExistingRows) return "downtime";
  if (a.blocksReads && a.lockSeconds > 2) return "downtime";
  if (a.blocksWrites && a.lockSeconds > 5) return "downtime";
  if (a.blocksWrites && a.lockSeconds > 0.5) return "warning";
  if (a.appCompatRisk) return "warning";
  return "safe";
}

const HEADLINES: Record<LockRisk, string> = {
  safe: "Safe: no meaningful lock on production traffic.",
  warning: "Warning: blocks writes briefly or breaks running app code.",
  downtime: "Downtime risk: this statement will stall or fail in production.",
};

export function simulateMigration(bp: ProjectBlueprint, p: MigrationProposal): MigrationSimulation {
  const snapshot = buildSnapshot(bp, p.table);
  const a = analyzeNaive(p, snapshot);
  const naiveRisk = classifyRisk(a);
  const effectiveRisk: LockRisk = p.strategy === "zero-downtime" ? "safe" : naiveRisk;
  const blockedPerSecond = (a.blocksReads ? snapshot.readsPerSecond : 0) + (a.blocksWrites ? snapshot.writesPerSecond : 0);
  const lockSeconds = round(a.lockSeconds, 2);

  const explanation = [...a.explanation];
  if (p.strategy === "zero-downtime" && naiveRisk !== "safe") {
    explanation.push("Strategy is set to the zero-downtime rewrite below, so production impact is limited to millisecond catalog locks.");
  }

  return {
    proposalId: p.id,
    kind: p.kind,
    label: p.label,
    table: p.table,
    strategy: p.strategy,
    naiveRisk,
    effectiveRisk,
    lockMode: a.lockMode,
    blocksReads: a.blocksReads,
    blocksWrites: a.blocksWrites,
    rewritesTable: a.rewritesTable,
    failsOnExistingRows: a.failsOnExistingRows,
    appCompatRisk: a.appCompatRisk,
    affectedRows: a.affectedRows,
    estimatedLockSeconds: lockSeconds,
    blockedQueriesEstimate: Math.round(blockedPerSecond * Math.max(lockSeconds, a.failsOnExistingRows ? 3 : 0)),
    headline: p.strategy === "zero-downtime" && naiveRisk !== "safe" ? `${HEADLINES.safe} (rewritten from: ${naiveRisk})` : HEADLINES[effectiveRisk],
    explanation,
    naiveSql: naiveSqlFor(p),
    safeSteps: safeStepsFor(p),
    snapshot,
  };
}

/** Full SQL text for a proposal under its current strategy. */
export function migrationSql(p: MigrationProposal): string {
  if (p.strategy === "naive") {
    return `-- ${p.label}\n-- Strategy: naive (single statement)\n${naiveSqlFor(p)}\n`;
  }
  const body = safeStepsFor(p)
    .map((s, i) => `-- Step ${i + 1}: ${s.title}\n-- ${s.note}\n${s.sql}`)
    .join("\n\n");
  return `-- ${p.label}\n-- Strategy: zero-downtime (expand / migrate / contract)\n\n${body}\n`;
}

export interface ProposalDraft {
  kind: MigrationKind;
  table: string;
  column: string;
  columnType?: ColumnType;
  defaultValue?: string;
  newName?: string;
  referencesTable?: string;
}

/** Returns a human-readable error, or null when the draft is valid against the schema. */
export function validateProposal(tables: Table[], d: ProposalDraft): string | null {
  const table = tables.find((t) => t.name === d.table);
  if (!table) return `Table "${d.table}" does not exist.`;
  const column = ident(d.column || "");
  const spec = getKindSpec(d.kind);
  const exists = table.columns.some((c) => c.name === column);
  if (spec.fields.includes("newColumn")) {
    if (!d.column.trim()) return "Enter a column name.";
    if (exists) return `Column "${column}" already exists on ${table.name}.`;
  }
  if (spec.fields.includes("existingColumn") && !exists) return `Column "${column}" does not exist on ${table.name}.`;
  if (spec.fields.includes("existingColumn") && column === "id" && d.kind !== "create_index" && d.kind !== "create_index_concurrently") {
    return "The primary key cannot be changed by this migration.";
  }
  if (spec.fields.includes("newName")) {
    const n = ident(d.newName ?? "");
    if (!d.newName?.trim()) return "Enter the new column name.";
    if (table.columns.some((c) => c.name === n)) return `Column "${n}" already exists.`;
  }
  if (spec.fields.includes("reference")) {
    if (!d.referencesTable || !tables.some((t) => t.name === d.referencesTable)) return "Choose a referenced table.";
  }
  if (spec.fields.includes("type") && !d.columnType) return "Choose a column type.";
  return null;
}

export function createProposal(d: ProposalDraft, now: string): MigrationProposal {
  const spec = getKindSpec(d.kind);
  const column = ident(d.column);
  const proposal: MigrationProposal = {
    id: `mig_${shortHash(`${d.kind}:${d.table}:${column}:${now}`)}`,
    kind: d.kind,
    label: `${spec.label}: ${d.table}.${column}`,
    table: d.table,
    column,
    strategy: "naive",
    status: "pending",
    createdAt: now,
  };
  if (d.columnType) proposal.columnType = d.columnType;
  const def = sanitizeDefault(d.defaultValue);
  if (def) proposal.defaultValue = def;
  if (d.newName) proposal.newName = ident(d.newName);
  if (d.referencesTable) proposal.referencesTable = d.referencesTable;
  if (d.kind === "create_index" || d.kind === "create_index_concurrently") proposal.indexColumns = [column];
  return proposal;
}

/** Returns new tables with the migration's end state applied. Input is not mutated. */
export function applyMigrationToSchema(tables: Table[], p: MigrationProposal): Table[] {
  return tables.map((table) => {
    if (table.name !== p.table) return table;
    const t: Table = { ...table, columns: table.columns.map((c) => ({ ...c })), indexes: table.indexes.map((i) => ({ ...i, columns: [...i.columns] })) };
    const col = t.columns.find((c) => c.name === p.column);
    switch (p.kind) {
      case "add_column_not_null_no_default":
      case "add_column_volatile_default":
      case "add_column_nullable": {
        if (col) return t;
        const added: Column = { name: p.column, type: p.columnType ?? "text", nullable: p.kind === "add_column_nullable" };
        if (p.defaultValue) added.default = p.defaultValue;
        const tsIndex = t.columns.findIndex((c) => c.name === "created_at");
        if (tsIndex >= 0) t.columns.splice(tsIndex, 0, added);
        else t.columns.push(added);
        return t;
      }
      case "drop_column":
        t.columns = t.columns.filter((c) => c.name !== p.column);
        t.indexes = t.indexes.filter((i) => !i.columns.includes(p.column));
        return t;
      case "create_index":
      case "create_index_concurrently": {
        const cols = p.indexColumns?.length ? p.indexColumns : [p.column];
        const name = indexNameFor(p.table, cols);
        if (!t.indexes.some((i) => i.name === name)) t.indexes.push({ name, columns: [...cols] });
        return t;
      }
      case "rename_column": {
        const next = p.newName ?? `${p.column}_new`;
        if (col) col.name = next;
        t.indexes = t.indexes.map((i) => ({ ...i, columns: i.columns.map((c) => (c === p.column ? next : c)) }));
        return t;
      }
      case "change_column_type":
        if (col && p.columnType) col.type = p.columnType;
        return t;
      case "add_foreign_key":
        if (col && p.referencesTable) col.references = { table: p.referencesTable, column: "id", onDelete: "restrict" };
        return t;
      case "add_unique_constraint":
        if (col) col.unique = true;
        return t;
    }
  });
}

export interface PendingRiskSummary {
  pending: number;
  safe: number;
  warning: number;
  downtime: number;
  simulations: MigrationSimulation[];
}

export function summarizePendingMigrations(bp: ProjectBlueprint): PendingRiskSummary {
  const simulations = bp.migrations.filter((m) => m.status === "pending").map((m) => simulateMigration(bp, m));
  return {
    pending: simulations.length,
    safe: simulations.filter((s) => s.effectiveRisk === "safe").length,
    warning: simulations.filter((s) => s.effectiveRisk === "warning").length,
    downtime: simulations.filter((s) => s.effectiveRisk === "downtime").length,
    simulations,
  };
}
