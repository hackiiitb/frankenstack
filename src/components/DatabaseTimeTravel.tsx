"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Database,
  FileCode2,
  History,
  KeyRound,
  Link2,
  Lock,
  LockOpen,
  Play,
  Plus,
  Table2,
  Trash2,
  Wand2,
} from "lucide-react";
import { COLUMN_TYPES, type ColumnType, type LockRisk, type MigrationKind, type MigrationProposal, type ProjectBlueprint, type Table } from "@/types/blueprint";
import { useBlueprint } from "@/context/BlueprintContext";
import {
  MIGRATION_KINDS,
  applyMigrationToSchema,
  createProposal,
  getKindSpec,
  simulateMigration,
  validateProposal,
  type MigrationSimulation,
  type ProposalDraft,
} from "@/lib/engines/migrationSimulator";
import { ENTITY_CATALOG, crudResource, customTable, libraryTable } from "@/lib/engines/synthesizer";
import { formatCompact, formatNumber, toSqlIdentifier } from "@/lib/utils";
import { Badge, Button, CodeBlock, EmptyState, OrganHeader, Panel, Segmented, StatusDot, TONE_TEXT, Toggle, cn, inputClass, riskTone, type Tone } from "@/components/ui";

const RISK_LABEL: Record<LockRisk, string> = { safe: "Safe", warning: "Warning", downtime: "Downtime Risk" };

const SENSITIVITY_TONE: Record<Table["sensitivity"], Tone> = { public: "info", internal: "neutral", confidential: "warn", pii: "bad", phi: "bad" };

/* ------------------------------------------------------------------ */
/* Schema cards                                                        */
/* ------------------------------------------------------------------ */

function SchemaCard({ table }: { table: Table }) {
  const { mutate, security } = useBlueprint();
  const finding = security.findings.find((f) => f.checkId === "missing-rls" && f.subject === table.name);
  const fkIndexed = (col: string) => table.indexes.some((i) => i.columns[0] === col);

  return (
    <div className={cn("flex flex-col rounded-lg border bg-zinc-950", table.rlsEnabled ? "border-zinc-800" : "border-rose-500/40")}>
      <div className="flex items-start justify-between gap-2 border-b border-zinc-800 px-3 py-2.5">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-mono text-sm font-semibold text-zinc-100">
            <Table2 className="h-3.5 w-3.5 text-zinc-500" />
            {table.name}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-zinc-500" title={table.description}>
            {table.description}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge tone={SENSITIVITY_TONE[table.sensitivity]}>{table.sensitivity.toUpperCase()}</Badge>
          <span className="font-mono text-[10px] text-zinc-500">{formatCompact(table.estimatedRows)} rows</span>
        </div>
      </div>
      <ul className="code-scroll max-h-56 flex-1 overflow-y-auto px-3 py-2">
        {table.columns.map((c) => (
          <li key={c.name} className="flex items-center gap-2 py-0.5 font-mono text-[11px]">
            <span className="w-3 shrink-0">
              {c.primaryKey ? <KeyRound className="h-3 w-3 text-amber-300" /> : c.references ? <Link2 className={cn("h-3 w-3", fkIndexed(c.name) ? "text-sky-400" : "text-rose-400")} /> : null}
            </span>
            <span className={cn("truncate", c.sensitive ? "text-rose-200" : "text-zinc-200")}>{c.name}</span>
            <span className="text-zinc-500">{c.type}</span>
            <span className="ml-auto flex shrink-0 items-center gap-1 text-[9px] uppercase">
              {!c.nullable && !c.primaryKey && <span className="text-zinc-500">nn</span>}
              {c.unique && <span className="text-violet-300">uq</span>}
              {c.sensitive && <span className="text-rose-300">pii</span>}
              {c.references && (
                <span className={fkIndexed(c.name) ? "text-sky-400" : "text-rose-400"} title={fkIndexed(c.name) ? "Indexed foreign key" : "Foreign key without index"}>
                  →{c.references.table.replace(/^auth\./, "auth.")}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {table.indexes.length > 0 && (
        <div className="border-t border-zinc-800 px-3 py-1.5">
          <p className="truncate font-mono text-[10px] text-zinc-500" title={table.indexes.map((i) => i.name).join(", ")}>
            idx: {table.indexes.map((i) => `(${i.columns.join(",")})`).join(" ")}
          </p>
        </div>
      )}
      <div className="border-t border-zinc-800 px-3 py-2">
        <Toggle
          checked={table.rlsEnabled}
          onChange={(v) =>
            mutate((bp) => ({ ...bp, tables: bp.tables.map((t) => (t.name === table.name ? { ...t, rlsEnabled: v } : t)) }), {
              category: "database",
              action: `${v ? "Enabled" : "Disabled"} RLS on public.${table.name}`,
              detail: `${table.sensitivity.toUpperCase()} table, ${table.tenantScoped ? "tenant-scoped by org_id" : "owner-scoped"}`,
            })
          }
          label={
            <span className="flex items-center gap-1.5 text-xs">
              {table.rlsEnabled ? <Lock className="h-3 w-3 text-emerald-400" /> : <LockOpen className="h-3 w-3 text-rose-400" />}
              Row-Level Security
            </span>
          }
          description={finding ? <span className="text-rose-400">{finding.severity} finding: open to every role</span> : table.tenantScoped ? "Policies key on org_id membership" : "Owner / self policies"}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Add table                                                           */
/* ------------------------------------------------------------------ */

function parseFields(text: string): Array<{ name: string; type: ColumnType; sensitive: boolean }> {
  const fields: Array<{ name: string; type: ColumnType; sensitive: boolean }> = [];
  for (const raw of text.split(/[\n,]/)) {
    const [n, t, flag] = raw.split(":").map((s) => s.trim());
    if (!n) continue;
    const name = toSqlIdentifier(n);
    if (["id", "org_id", "created_at", "updated_at"].includes(name) || fields.some((f) => f.name === name)) continue;
    const type = (COLUMN_TYPES as readonly string[]).includes(t ?? "") ? (t as ColumnType) : "text";
    fields.push({ name, type, sensitive: flag === "pii" || flag === "phi" || flag === "sensitive" });
  }
  return fields.slice(0, 20);
}

function insertTable(bp: ProjectBlueprint, table: Table, publicRead: boolean): ProjectBlueprint {
  const auditIdx = bp.tables.findIndex((t) => t.name === "audit_events");
  const tables = [...bp.tables];
  tables.splice(auditIdx >= 0 ? auditIdx : tables.length, 0, table);
  return { ...bp, tables, api: { ...bp.api, resources: [...bp.api.resources.filter((r) => r.kind === "crud"), crudResource(table, bp.roles, publicRead), ...bp.api.resources.filter((r) => r.kind === "agent")] } };
}

function AddTablePanel() {
  const { blueprint, mutate, notify } = useBlueprint();
  const [mode, setMode] = useState<"library" | "custom">("library");
  const options = ENTITY_CATALOG.filter((e) => !blueprint.tables.some((t) => t.name === e.table));
  const [pick, setPick] = useState(options[0]?.table ?? "");
  const [name, setName] = useState("");
  const [fieldsText, setFieldsText] = useState("title:text\nstatus:text\namount_cents:bigint\ncontact_email:text:pii");
  const selected = options.some((o) => o.table === pick) ? pick : options[0]?.table ?? "";

  const add = () => {
    let table: Table | null = null;
    let publicRead = false;
    if (mode === "library") {
      const built = libraryTable(blueprint, selected);
      if (built) {
        table = built.table;
        publicRead = built.publicRead;
      }
    } else {
      const id = toSqlIdentifier(name);
      const fields = parseFields(fieldsText);
      if (!name.trim() || blueprint.tables.some((t) => t.name === id)) {
        notify(blueprint.tables.some((t) => t.name === id) ? `Table ${id} already exists.` : "Enter a table name.", "warn");
        return;
      }
      if (fields.length === 0) {
        notify("Add at least one field (name:type).", "warn");
        return;
      }
      table = customTable(id, "", fields, blueprint.multiTenant);
    }
    if (!table) return;
    const t = table;
    mutate((bp) => insertTable(bp, t, publicRead), {
      category: "database",
      action: `Added table ${t.name}`,
      detail: `${t.columns.length} columns, RLS ${t.rlsEnabled ? "on" : "off"}, CRUD resource /api/${t.name.replace(/_/g, "-")} generated`,
    });
    notify(`Added ${t.name} and its API routes.${t.rlsEnabled ? "" : " RLS is off: Security will flag it."}`, t.rlsEnabled ? "good" : "warn");
    setName("");
  };

  return (
    <Panel title="Add table" icon={<Plus className="h-4 w-4" />} actions={<Segmented size="sm" value={mode} onChange={setMode} options={[{ value: "library", label: "Library" }, { value: "custom", label: "Custom" }]} />}>
      {mode === "library" ? (
        <div className="space-y-3">
          {options.length === 0 ? (
            <p className="text-xs text-zinc-500">Every library entity is already in this blueprint.</p>
          ) : (
            <>
              <select value={selected} onChange={(e) => setPick(e.target.value)} className={inputClass}>
                {options.map((o) => (
                  <option key={o.table} value={o.table}>
                    {o.table} · {o.domain}
                  </option>
                ))}
              </select>
              <p className="text-xs text-zinc-500">{options.find((o) => o.table === selected)?.description}</p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="table_name (plural, snake_case)" className={cn(inputClass, "font-mono")} />
          <label className="block">
            <span className="text-[11px] text-zinc-500">One field per line: name:type[:pii]. Types: {COLUMN_TYPES.join(", ")}</span>
            <textarea value={fieldsText} onChange={(e) => setFieldsText(e.target.value)} rows={4} className={cn(inputClass, "mt-1 font-mono text-xs")} />
          </label>
        </div>
      )}
      <Button className="mt-3 w-full" variant="primary" onClick={add} disabled={mode === "library" && options.length === 0}>
        <Plus className="h-4 w-4" /> Add table + API routes
      </Button>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Time-travel simulator                                               */
/* ------------------------------------------------------------------ */

function defaultColumnFor(kind: MigrationKind, table: Table | undefined): string {
  if (!table) return "";
  const spec = getKindSpec(kind);
  if (spec.fields.includes("newColumn")) {
    if (kind === "add_column_not_null_no_default") return "tax_region";
    if (kind === "add_column_volatile_default") return "external_ref";
    return "notes";
  }
  if (kind === "create_index" || kind === "create_index_concurrently" || kind === "add_foreign_key") {
    const fk = table.columns.find((c) => c.references && !c.primaryKey && c.name !== "org_id") ?? table.columns.find((c) => c.type === "uuid" && !c.primaryKey);
    if (fk) return fk.name;
  }
  return table.columns.find((c) => !c.primaryKey && !["org_id", "created_at", "updated_at"].includes(c.name))?.name ?? "";
}

function draftFor(kind: MigrationKind, table: Table | undefined, tables: Table[]): ProposalDraft {
  const spec = getKindSpec(kind);
  const draft: ProposalDraft = { kind, table: table?.name ?? "", column: defaultColumnFor(kind, table) };
  if (spec.fields.includes("type")) draft.columnType = kind === "add_column_volatile_default" ? "uuid" : kind === "change_column_type" ? "varchar" : "text";
  if (spec.fields.includes("default")) draft.defaultValue = "gen_random_uuid()";
  if (spec.fields.includes("newName")) draft.newName = `${draft.column}_v2`;
  if (spec.fields.includes("reference")) draft.referencesTable = tables.find((t) => t.name !== table?.name && !t.name.startsWith("audit"))?.name;
  return draft;
}

function SimulationResult({ sim }: { sim: MigrationSimulation }) {
  const tone = riskTone(sim.naiveRisk);
  const stats = [
    { label: "Lock mode", value: sim.lockMode },
    { label: "Affected rows", value: formatNumber(sim.affectedRows) },
    { label: "Est. lock held", value: sim.estimatedLockSeconds < 1 ? `${Math.round(sim.estimatedLockSeconds * 1000)} ms` : `${sim.estimatedLockSeconds.toFixed(1)} s` },
    { label: "Queries blocked", value: formatNumber(sim.blockedQueriesEstimate) },
  ];
  return (
    <div className="space-y-4 animate-in">
      <div className={cn("rounded-md border p-3", tone === "good" ? "border-emerald-500/30 bg-emerald-500/5" : tone === "warn" ? "border-amber-500/30 bg-amber-500/5" : "border-rose-500/30 bg-rose-500/5")}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={tone} className="text-xs">
            {RISK_LABEL[sim.naiveRisk]}
          </Badge>
          <span className={cn("text-sm font-medium", TONE_TEXT[tone])}>{sim.headline}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone={sim.blocksReads ? "bad" : "good"}>{sim.blocksReads ? "blocks reads" : "reads OK"}</Badge>
          <Badge tone={sim.blocksWrites ? "bad" : "good"}>{sim.blocksWrites ? "blocks writes" : "writes OK"}</Badge>
          {sim.rewritesTable && <Badge tone="bad">full table rewrite</Badge>}
          {sim.failsOnExistingRows && <Badge tone="bad">fails on existing rows</Badge>}
          {sim.appCompatRisk && <Badge tone="warn">breaks running app code</Badge>}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2">
            <dt className="text-[10px] uppercase tracking-wider text-zinc-500">{s.label}</dt>
            <dd className="mt-0.5 truncate font-mono text-xs font-semibold text-zinc-100" title={s.value}>
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
      <ul className="space-y-1">
        {sim.explanation.map((e) => (
          <li key={e} className="flex gap-2 text-xs text-zinc-300">
            <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-zinc-600" />
            {e}
          </li>
        ))}
      </ul>
      <div>
        <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-rose-300/80">Proposed (naive) SQL</p>
        <CodeBlock code={sim.naiveSql} language="sql" maxHeight={120} downloadable={false} />
      </div>
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-emerald-300/80">
          <Wand2 className="h-3 w-3" /> Safe zero-downtime rewrite · {sim.safeSteps.length} step{sim.safeSteps.length > 1 ? "s" : ""}
        </p>
        <ol className="space-y-3">
          {sim.safeSteps.map((step, i) => (
            <li key={step.title} className="rounded-md border border-zinc-800 bg-zinc-950/60 p-2.5">
              <p className="text-xs font-medium text-zinc-100">
                <span className="mr-1.5 font-mono text-emerald-400">{i + 1}.</span>
                {step.title}
              </p>
              <p className="mb-2 mt-0.5 text-[11px] text-zinc-500">{step.note}</p>
              <CodeBlock code={step.sql} language="sql" maxHeight={180} downloadable={false} />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function TimeTravelSimulator({ focusId }: { focusId: string | null }) {
  const { blueprint, mutate, notify } = useBlueprint();
  const tables = blueprint.tables;
  const firstDomain = tables.find((t) => !t.system) ?? tables[0];
  const [draft, setDraft] = useState<ProposalDraft>(() => draftFor("add_column_not_null_no_default", firstDomain, tables));
  const [rowsOverride, setRowsOverride] = useState<number | null>(null);
  const [ran, setRan] = useState<ProposalDraft | null>(null);
  const [ranAt, setRanAt] = useState(0);

  const table = tables.find((t) => t.name === draft.table);
  const spec = getKindSpec(draft.kind);
  const error = validateProposal(tables, draft);
  const focused = focusId ? blueprint.migrations.find((m) => m.id === focusId) : undefined;

  const withRows = (bp: ProjectBlueprint, tableName: string): ProjectBlueprint =>
    rowsOverride === null ? bp : { ...bp, tables: bp.tables.map((t) => (t.name === tableName ? { ...t, estimatedRows: rowsOverride } : t)) };

  // Pure and cheap (a few arithmetic ops), so it is recomputed on every render.
  let sim: MigrationSimulation | null = null;
  if (focused) sim = simulateMigration(withRows(blueprint, focused.table), focused);
  else if (ran && !validateProposal(tables, ran)) sim = simulateMigration(withRows(blueprint, ran.table), createProposal(ran, "1970-01-01T00:00:00.000Z"));

  const changeKind = (kind: MigrationKind) => {
    setDraft(draftFor(kind, table, tables));
    setRan(null);
  };
  const changeTable = (name: string) => {
    setDraft(draftFor(draft.kind, tables.find((t) => t.name === name), tables));
    setRowsOverride(null);
    setRan(null);
  };
  const scenario = (kind: MigrationKind) => {
    const target = kind === "drop_column" ? tables.find((t) => !t.system && t.columns.some((c) => c.name.startsWith("legacy_"))) ?? firstDomain : firstDomain;
    const d = draftFor(kind, target, tables);
    if (kind === "drop_column") {
      const legacy = target?.columns.find((c) => c.name.startsWith("legacy_"));
      if (legacy) d.column = legacy.name;
    }
    setDraft(d);
    setRowsOverride(null);
    setRan(d);
    setRanAt(Date.now());
  };

  const queue = (strategy: MigrationProposal["strategy"]) => {
    if (error) return;
    const proposal = { ...createProposal(draft, new Date().toISOString()), strategy };
    const risk = simulateMigration(blueprint, proposal);
    mutate((bp) => ({ ...bp, migrations: [...bp.migrations, proposal] }), {
      category: "database",
      action: `Queued migration: ${proposal.label}`,
      detail: `strategy ${strategy}, dry-run risk ${risk.naiveRisk} → effective ${risk.effectiveRisk}, ${risk.affectedRows} rows`,
    });
    notify(`Queued ${strategy === "naive" ? "naive" : "zero-downtime"} migration (${RISK_LABEL[risk.effectiveRisk]}).`, risk.effectiveRisk === "safe" ? "good" : risk.effectiveRisk === "warning" ? "warn" : "bad");
  };

  const snapshotRows = focused ? (rowsOverride ?? tables.find((t) => t.name === focused.table)?.estimatedRows ?? 0) : rowsOverride ?? table?.estimatedRows ?? 0;

  return (
    <Panel title="Migration Time-Travel dry-run" icon={<History className="h-4 w-4" />} subtitle="Run a proposed migration against a simulated production snapshot before it reaches production">
      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(["add_column_not_null_no_default", "drop_column", "create_index_concurrently"] as MigrationKind[]).map((k) => (
              <button key={k} type="button" onClick={() => scenario(k)} className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-400 hover:border-zinc-600 hover:text-zinc-200">
                {getKindSpec(k).label}
              </button>
            ))}
          </div>
          {focused && (
            <div className="flex items-center justify-between rounded-md border border-sky-500/30 bg-sky-500/5 px-2.5 py-1.5 text-[11px] text-sky-300">
              Inspecting queued: {focused.label}
            </div>
          )}
          <label className="block space-y-1">
            <span className="text-[11px] text-zinc-500">Operation</span>
            <select value={draft.kind} onChange={(e) => changeKind(e.target.value as MigrationKind)} className={inputClass}>
              {MIGRATION_KINDS.map((k) => (
                <option key={k.kind} value={k.kind}>
                  {k.label}
                </option>
              ))}
            </select>
            <span className="block text-[11px] text-zinc-500">{spec.description}</span>
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-zinc-500">Table</span>
            <select value={draft.table} onChange={(e) => changeTable(e.target.value)} className={cn(inputClass, "font-mono")}>
              {tables.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name} ({formatCompact(t.estimatedRows)} rows)
                </option>
              ))}
            </select>
          </label>
          {spec.fields.includes("newColumn") && (
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-500">New column</span>
              <input value={draft.column} onChange={(e) => setDraft({ ...draft, column: e.target.value })} className={cn(inputClass, "font-mono")} />
            </label>
          )}
          {spec.fields.includes("existingColumn") && table && (
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-500">Column</span>
              <select value={draft.column} onChange={(e) => setDraft({ ...draft, column: e.target.value, ...(spec.fields.includes("newName") ? { newName: `${e.target.value}_v2` } : {}) })} className={cn(inputClass, "font-mono")}>
                {table.columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} · {c.type}
                  </option>
                ))}
              </select>
            </label>
          )}
          {spec.fields.includes("type") && (
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-500">{draft.kind === "change_column_type" ? "New type" : "Type"}</span>
              <select value={draft.columnType} onChange={(e) => setDraft({ ...draft, columnType: e.target.value as ColumnType })} className={cn(inputClass, "font-mono")}>
                {COLUMN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          )}
          {spec.fields.includes("default") && (
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-500">Default expression</span>
              <input value={draft.defaultValue ?? ""} onChange={(e) => setDraft({ ...draft, defaultValue: e.target.value })} className={cn(inputClass, "font-mono")} />
            </label>
          )}
          {spec.fields.includes("newName") && (
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-500">New name</span>
              <input value={draft.newName ?? ""} onChange={(e) => setDraft({ ...draft, newName: e.target.value })} className={cn(inputClass, "font-mono")} />
            </label>
          )}
          {spec.fields.includes("reference") && (
            <label className="block space-y-1">
              <span className="text-[11px] text-zinc-500">References table</span>
              <select value={draft.referencesTable ?? ""} onChange={(e) => setDraft({ ...draft, referencesTable: e.target.value })} className={cn(inputClass, "font-mono")}>
                {tables
                  .filter((t) => t.name !== draft.table)
                  .map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </label>
          )}

          <div className="rounded-md border border-dashed border-zinc-800 p-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-500">Snapshot rows (what-if)</span>
              <span className="font-mono text-zinc-200">{formatNumber(snapshotRows)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={8}
              step={0.1}
              value={snapshotRows > 0 ? Math.log10(snapshotRows) : 0}
              onChange={(e) => {
                const v = Number(e.target.value);
                setRowsOverride(v === 0 ? 0 : Math.round(10 ** v));
              }}
              className="mt-1 w-full"
              aria-label="Snapshot row count"
            />
            <div className="flex justify-between font-mono text-[9px] text-zinc-600">
              <span>0</span>
              <span>10K</span>
              <span>1M</span>
              <span>100M</span>
            </div>
            {rowsOverride !== null && (
              <button type="button" onClick={() => setRowsOverride(null)} className="mt-1 text-[10px] text-lime-400 hover:underline">
                Reset to blueprint estimate
              </button>
            )}
          </div>

          {error && !focused && (
            <p className="flex items-center gap-1.5 text-xs text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" /> {error}
            </p>
          )}
          <Button
            className="w-full"
            variant="primary"
            disabled={Boolean(error)}
            onClick={() => {
              setRan({ ...draft });
              setRanAt(Date.now());
            }}
          >
            <Play className="h-4 w-4" /> Run dry-run
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" disabled={Boolean(error)} onClick={() => queue("naive")}>
              Queue as written
            </Button>
            <Button size="sm" disabled={Boolean(error)} onClick={() => queue("zero-downtime")}>
              <Wand2 className="h-3.5 w-3.5" /> Queue safe rewrite
            </Button>
          </div>
        </div>
        <div className="min-w-0">
          {sim ? (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-3 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 font-mono text-[11px] text-zinc-400">
                <span className="flex items-center gap-1.5 text-zinc-300">
                  <Clock className="h-3.5 w-3.5" /> snapshot public.{sim.snapshot.table}
                </span>
                <span>{formatNumber(sim.snapshot.rows)} rows</span>
                <span>{sim.snapshot.sizeMb} MB</span>
                <span>{sim.snapshot.writesPerSecond} writes/s</span>
                <span>{sim.snapshot.readsPerSecond} reads/s</span>
                {sim.snapshot.referencedBy.length > 0 && <span>← {sim.snapshot.referencedBy.join(", ")}</span>}
              </div>
              <SimulationResult key={`${sim.proposalId}:${ranAt}`} sim={sim} />
            </>
          ) : (
            <EmptyState icon={<History className="h-6 w-6" />} title="No dry-run yet" description="Pick a scenario or build a migration, then run it against the production snapshot to see lock risk, affected rows and a zero-downtime rewrite." />
          )}
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Pending timeline                                                    */
/* ------------------------------------------------------------------ */

function MigrationTimeline({ focusId, onFocus }: { focusId: string | null; onFocus: (id: string | null) => void }) {
  const { blueprint, mutate, notify } = useBlueprint();
  const items = blueprint.migrations;

  const setStrategy = (m: MigrationProposal, strategy: MigrationProposal["strategy"]) =>
    mutate((bp) => ({ ...bp, migrations: bp.migrations.map((x) => (x.id === m.id ? { ...x, strategy } : x)) }), {
      category: "database",
      action: `Set ${strategy} strategy: ${m.label}`,
      detail: strategy === "zero-downtime" ? "Adopted expand/migrate/contract rewrite" : "Reverted to single-statement migration",
    });

  const apply = (m: MigrationProposal) => {
    const draft: ProposalDraft = { kind: m.kind, table: m.table, column: m.column, columnType: m.columnType, defaultValue: m.defaultValue, newName: m.newName, referencesTable: m.referencesTable };
    const invalid = validateProposal(blueprint.tables, draft);
    if (invalid) {
      notify(`Cannot apply: ${invalid}`, "warn");
      return;
    }
    const sim = simulateMigration(blueprint, m);
    mutate(
      (bp) => ({
        ...bp,
        tables: applyMigrationToSchema(bp.tables, m),
        migrations: bp.migrations.map((x) => (x.id === m.id ? { ...x, status: "applied" as const, appliedAt: new Date().toISOString() } : x)),
      }),
      { category: "database", action: `Applied migration: ${m.label}`, detail: `${m.strategy} strategy, effective risk ${sim.effectiveRisk}, ${sim.affectedRows} rows` },
    );
    if (focusId === m.id) onFocus(null);
    notify(`Applied ${m.label}. Schema, SQL and API schemas updated.`, "good");
  };

  const discard = (m: MigrationProposal) => {
    mutate((bp) => ({ ...bp, migrations: bp.migrations.filter((x) => x.id !== m.id) }), { category: "database", action: `Discarded migration: ${m.label}`, detail: m.kind });
    if (focusId === m.id) onFocus(null);
  };

  return (
    <Panel title="Migration timeline" icon={<Clock className="h-4 w-4" />} subtitle="Pending migrations count against DB Safety until they are lock-safe">
      {items.length === 0 ? (
        <EmptyState icon={<Check className="h-6 w-6" />} title="No migrations" description="Queue one from the dry-run simulator." />
      ) : (
        <ol className="relative space-y-3 border-l border-dashed border-zinc-700 pl-5">
          {items.map((m) => {
            const sim = simulateMigration(blueprint, m);
            const tone = m.status === "applied" ? "neutral" : riskTone(sim.effectiveRisk);
            const blocked = m.status === "pending" && sim.effectiveRisk === "downtime";
            return (
              <li key={m.id} className="relative">
                <span className="absolute -left-[25px] top-3">
                  <StatusDot tone={tone} pulse={blocked} />
                </span>
                <div className={cn("rounded-md border bg-zinc-950 p-3", focusId === m.id ? "border-sky-500/50" : "border-zinc-800", m.status === "applied" && "opacity-60")}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-zinc-100">{m.label}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                        {m.status === "applied" ? `applied ${new Date(m.appliedAt ?? m.createdAt).toLocaleString()}` : `${formatNumber(sim.affectedRows)} rows · lock ${sim.lockMode}`}
                      </p>
                    </div>
                    {m.status === "pending" ? (
                      <div className="flex items-center gap-1.5">
                        {sim.naiveRisk !== sim.effectiveRisk && <Badge tone={riskTone(sim.naiveRisk)} className="line-through opacity-60">{RISK_LABEL[sim.naiveRisk]}</Badge>}
                        <Badge tone={riskTone(sim.effectiveRisk)}>{RISK_LABEL[sim.effectiveRisk]}</Badge>
                      </div>
                    ) : (
                      <Badge>applied</Badge>
                    )}
                  </div>
                  {m.status === "pending" && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <Segmented
                        size="sm"
                        value={m.strategy}
                        onChange={(v) => setStrategy(m, v)}
                        options={[
                          { value: "naive", label: "As written" },
                          { value: "zero-downtime", label: "Zero-downtime" },
                        ]}
                      />
                      <Button size="sm" variant="ghost" onClick={() => onFocus(focusId === m.id ? null : m.id)}>
                        {focusId === m.id ? "Close dry-run" : "Dry-run"}
                      </Button>
                      <Button size="sm" variant={blocked ? "secondary" : "primary"} disabled={blocked} onClick={() => apply(m)} title={blocked ? "Switch to the zero-downtime strategy before applying" : "Apply to schema"}>
                        Apply
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => discard(m)} aria-label="Discard migration">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                      {blocked && <span className="text-[10px] text-rose-400">Blocked: would cause downtime</span>}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Organ                                                               */
/* ------------------------------------------------------------------ */

export function DatabaseTimeTravel() {
  const { blueprint, readiness, files, pending } = useBlueprint();
  const [focusId, setFocusId] = useState<string | null>(null);
  const [sqlPath, setSqlPath] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "domain" | "issues">("all");
  const category = readiness.categories.find((c) => c.key === "database");
  const sqlFilesList = files.filter((f) => f.language === "sql");
  const activeSql = sqlFilesList.find((f) => f.path === sqlPath) ?? sqlFilesList.find((f) => f.path.includes("rls_policies")) ?? sqlFilesList[0];
  const rlsOn = blueprint.tables.filter((t) => t.rlsEnabled).length;

  const tables = blueprint.tables.filter((t) => (filter === "domain" ? !t.system : filter === "issues" ? !t.rlsEnabled || t.columns.some((c) => c.references && !c.primaryKey && !t.indexes.some((i) => i.columns[0] === c.name)) : true));

  return (
    <div className="space-y-6">
      <OrganHeader
        kicker="Organ 3 · DB Safety · 20%"
        title="Database & Migration Time-Traveler"
        description="Schema cards with per-table RLS, generated PostgreSQL DDL and policies, and a dry-run simulator that shows a migration's production impact before you ship it."
        score={category?.score}
        actions={
          <div className="flex flex-wrap gap-1.5">
            <Badge tone={rlsOn === blueprint.tables.length ? "good" : "bad"}>
              RLS {rlsOn}/{blueprint.tables.length}
            </Badge>
            <Badge tone={pending.downtime ? "bad" : pending.warning ? "warn" : "good"}>{pending.pending} pending</Badge>
            <Badge>{blueprint.stack.database === "supabase" ? "Supabase" : "PostgreSQL"}</Badge>
          </div>
        }
      />

      <Panel
        title="Schema"
        icon={<Database className="h-4 w-4" />}
        subtitle="Key icons mark primary keys. Links mark foreign keys: blue means indexed, red means missing an index."
        actions={
          <Segmented
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: `All (${blueprint.tables.length})` },
              { value: "domain", label: "Domain" },
              { value: "issues", label: "Issues" },
            ]}
          />
        }
      >
        {tables.length === 0 ? (
          <EmptyState icon={<Check className="h-6 w-6" />} title="No schema issues" description="Every table has RLS and indexed foreign keys." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {tables.map((t) => (
              <SchemaCard key={t.name} table={t} />
            ))}
          </div>
        )}
      </Panel>

      <TimeTravelSimulator key={focusId ?? "draft"} focusId={focusId} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <MigrationTimeline focusId={focusId} onFocus={setFocusId} />
        <AddTablePanel />
      </div>

      <Panel title="Generated SQL" icon={<FileCode2 className="h-4 w-4" />} subtitle={`${sqlFilesList.length} migration files · DDL, RLS policies, pending migrations`}>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {sqlFilesList.map((f) => (
            <button
              key={f.path}
              type="button"
              onClick={() => setSqlPath(f.path)}
              className={cn("rounded border px-2 py-1 font-mono text-[11px]", activeSql?.path === f.path ? "border-lime-400/40 bg-lime-400/10 text-lime-200" : "border-zinc-800 text-zinc-400 hover:text-zinc-200")}
            >
              {f.path.split("/").pop()}
            </button>
          ))}
        </div>
        {activeSql && <CodeBlock code={activeSql.content} path={activeSql.path} language="sql" maxHeight={480} />}
      </Panel>
    </div>
  );
}
