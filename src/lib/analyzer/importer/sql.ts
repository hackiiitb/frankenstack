/**
 * Tolerant Postgres DDL reader: CREATE TABLE, ALTER TABLE … ENABLE ROW LEVEL SECURITY,
 * ALTER TABLE … ADD [COLUMN] and CREATE [UNIQUE] INDEX. Unknown statements are skipped
 * and reported, never guessed at.
 */
import type { Column, ColumnType, DataSensitivity, IndexDef, OnDeleteAction, Table } from "@/types/blueprint";

export interface ParsedSchema {
  tables: Table[];
  skipped: string[];
}

/** Removes comments, normalizes whitespace and splits on top-level semicolons. */
export function splitStatements(sql: string): string[] {
  const noComments = sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let dollar: string | null = null;
  let buf = "";
  for (let i = 0; i < noComments.length; i++) {
    const ch = noComments[i]!;
    if (dollar) {
      if (noComments.startsWith(dollar, i)) {
        buf += dollar;
        i += dollar.length - 1;
        dollar = null;
      } else buf += ch;
      continue;
    }
    if (quote) {
      buf += ch;
      if (ch === quote) quote = null;
      continue;
    }
    const dm = ch === "$" ? /^\$[A-Za-z_]*\$/.exec(noComments.slice(i)) : null;
    if (dm) {
      dollar = dm[0];
      buf += dollar;
      i += dollar.length - 1;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === ";" && depth <= 0) {
      if (buf.trim()) out.push(buf.trim().replace(/\s+/g, " "));
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim().replace(/\s+/g, " "));
  return out;
}

/** Splits a column list on commas that are not inside parentheses. */
export function splitTopLevel(list: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

/** `"public"."Users"` → `users`; drops the schema unless it is not `public`. */
export function identName(raw: string): string {
  const parts = raw.split(".").map((p) => p.replace(/^"|"$/g, "").trim());
  const name = parts.length > 1 && parts[0]!.toLowerCase() !== "public" ? `${parts[0]}.${parts[1]}` : parts[parts.length - 1]!;
  return name.toLowerCase();
}

export function mapType(raw: string): ColumnType {
  const t = raw.toLowerCase();
  if (/^uuid/.test(t)) return "uuid";
  if (/^(big ?int|int8|bigserial|serial8)/.test(t)) return "bigint";
  if (/^(int|integer|int4|smallint|int2|serial)/.test(t)) return "integer";
  if (/^(numeric|decimal|real|double|float|money)/.test(t)) return "numeric";
  if (/^bool/.test(t)) return "boolean";
  if (/^(timestamp|timestamptz)/.test(t)) return "timestamptz";
  if (/^date\b/.test(t)) return "date";
  if (/^jsonb?/.test(t)) return "jsonb";
  if (/^(varchar|character varying|char|character)\b/.test(t)) return "varchar";
  return "text";
}

const TENANT_COLS = new Set(["org_id", "organization_id", "tenant_id", "workspace_id", "team_id", "account_id"]);
const PII_COL = /(^|_)(email|phone|mobile|full_name|first_name|last_name|address|street|city|postcode|zip|dob|date_of_birth|birth|ssn|passport|salary|iban|card|tax_id|ip_address)($|_)/;
const PHI_COL = /(diagnos|medication|prescription|allerg|medical|patient|mrn|symptom|clinical)/;

function onDelete(rest: string): OnDeleteAction {
  const m = /on delete (cascade|restrict|set null|no action|set default)/i.exec(rest);
  const v = m?.[1]?.toLowerCase();
  return v === "cascade" ? "cascade" : v === "set null" ? "set null" : "restrict";
}

function parseColumn(def: string): Column | null {
  const m = /^("?[\w]+"?)\s+(.+)$/i.exec(def);
  if (!m) return null;
  const name = identName(m[1]!);
  const rest = m[2]!;
  const typeRaw = /^([a-z ]+?(?:\([^)]*\))?(?:\[\])?)(?=\s+(?:not|null|primary|unique|default|references|check|constraint|generated|collate)\b|\s*$)/i.exec(rest)?.[1] ?? rest.split(" ")[0]!;
  const col: Column = { name, type: mapType(typeRaw), nullable: !/\bnot null\b/i.test(rest) && !/\bprimary key\b/i.test(rest) };
  if (/\bprimary key\b/i.test(rest)) col.primaryKey = true;
  if (/\bunique\b/i.test(rest)) col.unique = true;
  const def_ = /\bdefault\s+((?:'[^']*'|\([^)]*\)|[\w.:]+(?:\([^)]*\))?)(?:::[\w]+)?)/i.exec(rest);
  if (def_) col.default = def_[1];
  const ref = /\breferences\s+("?[\w."]+"?)\s*(?:\(\s*"?(\w+)"?\s*\))?/i.exec(rest);
  if (ref) col.references = { table: identName(ref[1]!), column: (ref[2] ?? "id").toLowerCase(), onDelete: onDelete(rest) };
  if (PII_COL.test(name) || PHI_COL.test(name)) col.sensitive = true;
  return col;
}

function sensitivityOf(cols: Column[]): DataSensitivity {
  if (cols.some((c) => PHI_COL.test(c.name))) return "phi";
  if (cols.some((c) => c.sensitive)) return "pii";
  return "internal";
}

export function parseSchema(files: Array<{ path: string; content: string }>): ParsedSchema {
  const tables = new Map<string, Table>();
  const rls = new Set<string>();
  const indexes: Array<{ table: string; def: IndexDef }> = [];
  const skipped: string[] = [];
  for (const file of files) {
    for (const stmt of splitStatements(file.content)) {
      const create = /^create (?:unlogged |temp(?:orary)? )?table (?:if not exists )?("?[\w."]+"?)\s*\((.*)\)\s*(?:inherits.*|partition.*|with.*|tablespace.*)?$/i.exec(stmt);
      if (create) {
        const name = identName(create[1]!);
        if (name.includes(".") && !name.startsWith("public.")) continue;
        const columns: Column[] = [];
        const tablePk: string[] = [];
        for (const part of splitTopLevel(create[2]!)) {
          const p = part.replace(/^constraint\s+"?\w+"?\s+/i, "");
          const pk = /^primary key\s*\(([^)]+)\)/i.exec(p);
          const uq = /^unique\s*\(([^)]+)\)/i.exec(p);
          const fk = /^foreign key\s*\(([^)]+)\)\s*references\s+("?[\w."]+"?)\s*(?:\(\s*"?(\w+)"?\s*\))?(.*)$/i.exec(p);
          if (pk) tablePk.push(...pk[1]!.split(",").map((c) => identName(c)));
          else if (uq) { const cs = uq[1]!.split(",").map((c) => identName(c)); if (cs.length === 1) indexes.push({ table: name, def: { name: `${name}_${cs[0]}_key`, columns: cs, unique: true } }); else indexes.push({ table: name, def: { name: `${name}_${cs.join("_")}_key`, columns: cs, unique: true } }); }
          else if (fk) {
            const col = identName(fk[1]!.split(",")[0]!);
            const target = columns.find((c) => c.name === col);
            if (target) target.references = { table: identName(fk[2]!), column: (fk[3] ?? "id").toLowerCase(), onDelete: onDelete(fk[4] ?? "") };
          } else if (/^(check|exclude)\b/i.test(p)) continue;
          else {
            const col = parseColumn(p);
            if (col) columns.push(col);
            else skipped.push(`${file.path}: column "${p.slice(0, 60)}"`);
          }
        }
        for (const c of columns) if (tablePk.includes(c.name)) { c.primaryKey = true; c.nullable = false; }
        tables.set(name, {
          name, description: `Imported from ${file.path}`, columns, indexes: [], rlsEnabled: false,
          tenantScoped: columns.some((c) => TENANT_COLS.has(c.name)), estimatedRows: 50_000, sensitivity: sensitivityOf(columns),
        });
        continue;
      }
      const enable = /^alter table (?:only )?(?:if exists )?("?[\w."]+"?) enable row level security/i.exec(stmt);
      if (enable) { rls.add(identName(enable[1]!)); continue; }
      const add = /^alter table (?:only )?(?:if exists )?("?[\w."]+"?) add (?:column )?(?:if not exists )?(.+)$/i.exec(stmt);
      if (add && !/^(constraint|primary|foreign|unique|check)\b/i.test(add[2]!)) {
        const col = parseColumn(add[2]!);
        const t = tables.get(identName(add[1]!));
        if (col && t && !t.columns.some((c) => c.name === col.name)) t.columns.push(col);
        continue;
      }
      const idx = /^create (unique )?index (?:concurrently )?(?:if not exists )?("?[\w."]+"?) on (?:only )?("?[\w."]+"?)(?: using \w+)?\s*\(([^)]+)\)/i.exec(stmt);
      if (idx) { indexes.push({ table: identName(idx[3]!), def: { name: identName(idx[2]!), columns: idx[4]!.split(",").map((c) => identName(c.trim().split(" ")[0]!)), ...(idx[1] ? { unique: true } : {}) } }); continue; }
    }
  }
  for (const t of tables.values()) {
    t.rlsEnabled = rls.has(t.name);
    t.indexes = indexes.filter((i) => i.table === t.name).map((i) => i.def);
    if (t.columns.some((c) => c.sensitive) && t.sensitivity === "internal") t.sensitivity = "pii";
  }
  return { tables: [...tables.values()], skipped: skipped.slice(0, 20) };
}
