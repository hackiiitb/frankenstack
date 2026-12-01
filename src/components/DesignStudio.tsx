"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Check, LayoutDashboard, Monitor, Palette, Plus, Search, Type, Wand2, X } from "lucide-react";
import type { ColorTokenKey, DesignTokens, FontPairing, Table } from "@/types/blueprint";
import { useBlueprint } from "@/context/BlueprintContext";
import {
  FONT_PAIRINGS,
  adjustForContrast,
  autoFixContrast,
  bestOnColor,
  evaluateDesignContrast,
  fontStack,
  normalizeHex,
  shade,
  type ContrastPairCheck,
} from "@/lib/engines/wcag";
import { findFile } from "@/lib/fileTree";
import { fnv1a, formatCompact, singularize, toTitle } from "@/lib/utils";
import { Badge, Button, CodeBlock, OrganHeader, Panel, Segmented, cn, inputClass } from "@/components/ui";

/* ------------------------------------------------------------------ */
/* Token editing                                                       */
/* ------------------------------------------------------------------ */

const COLOR_FIELDS: Array<{ key: ColorTokenKey; label: string; hint: string }> = [
  { key: "primary", label: "Primary", hint: "Buttons, links, active nav" },
  { key: "accent", label: "Accent", hint: "Badges, focus, charts" },
  { key: "surface", label: "Surface", hint: "Page background" },
  { key: "surfaceAlt", label: "Surface alt", hint: "Cards, sidebar" },
  { key: "foreground", label: "Foreground", hint: "Body text" },
  { key: "muted", label: "Muted", hint: "Secondary text" },
  { key: "border", label: "Border", hint: "Dividers, inputs" },
];

const QUICK_PALETTES: Array<{ name: string; tokens: Partial<DesignTokens> }> = [
  { name: "Lab Lime", tokens: { primary: "#a3e635", accent: "#22d3ee", surface: "#0a0d12", surfaceAlt: "#121821", foreground: "#e8edf5", muted: "#94a3b8", border: "#1f2937" } },
  { name: "Indigo Ledger", tokens: { primary: "#818cf8", accent: "#34d399", surface: "#0b1020", surfaceAlt: "#121a2b", foreground: "#e6ebf5", muted: "#94a3b8", border: "#1f2a3d" } },
  { name: "Clinic Teal", tokens: { primary: "#2dd4bf", accent: "#60a5fa", surface: "#071316", surfaceAlt: "#0d1d21", foreground: "#e6f4f1", muted: "#8fb3ad", border: "#16302f" } },
  { name: "Paper Light", tokens: { primary: "#4338ca", accent: "#0f766e", surface: "#ffffff", surfaceAlt: "#f4f4f5", foreground: "#18181b", muted: "#52525b", border: "#e4e4e7" } },
];

function diffTokens(a: DesignTokens, b: DesignTokens): string[] {
  const changes: string[] = [];
  for (const key of Object.keys(b) as Array<keyof DesignTokens>) {
    if (a[key] !== b[key]) changes.push(`${key} ${String(a[key])} → ${String(b[key])}`);
  }
  return changes;
}

function ColorField({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (hex: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = (raw: string) => {
    const hex = normalizeHex(raw);
    if (hex) onChange(hex);
    else setText(value);
  };
  return (
    <div className="flex items-center gap-3">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 w-8 shrink-0" aria-label={`${label} color`} />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-zinc-200">{label}</p>
        <p className="truncate text-[10px] text-zinc-500">{hint}</p>
      </div>
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const hex = normalizeHex(e.target.value);
          if (hex && e.target.value.replace("#", "").length === 6) onChange(hex);
        }}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
        }}
        spellCheck={false}
        className="w-[88px] shrink-0 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-xs uppercase text-zinc-100 focus:border-lime-400/50 focus:outline-none focus:ring-1 focus:ring-lime-400/40"
        aria-label={`${label} hex`}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Contrast matrix                                                     */
/* ------------------------------------------------------------------ */

function ContrastRow({ check, onFix }: { check: ContrastPairCheck; onFix: () => void }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <div className="flex h-9 w-14 shrink-0 items-center justify-center rounded border border-zinc-800 text-sm font-semibold" style={{ background: check.background, color: check.foreground }}>
        {check.kind === "ui" ? <span className="h-3 w-8 rounded-full" style={{ background: check.foreground }} /> : "Aa"}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-zinc-200">{check.label}</p>
        <p className="truncate text-[10px] text-zinc-500">{check.description}</p>
      </div>
      <div className="text-right">
        <p className={cn("font-mono text-sm font-semibold tabular-nums", check.passed ? "text-emerald-400" : "text-rose-400")}>{check.ratio.toFixed(2)}:1</p>
        <p className="text-[10px] text-zinc-500">needs {check.required}:1</p>
      </div>
      <div className="flex w-[118px] shrink-0 flex-wrap justify-end gap-1">
        {check.kind === "ui" ? (
          <Badge tone={check.grade.nonText ? "good" : "bad"}>1.4.11 {check.grade.nonText ? "✓" : "✗"}</Badge>
        ) : (
          <>
            <Badge tone={check.grade.aaNormal ? "good" : "bad"}>AA {check.grade.aaNormal ? "✓" : "✗"}</Badge>
            <Badge tone={check.grade.aaaNormal ? "good" : check.grade.aaLarge ? "warn" : "bad"}>AAA {check.grade.aaaNormal ? "✓" : "✗"}</Badge>
          </>
        )}
      </div>
      <div className="w-14 shrink-0 text-right">
        {!check.passed && check.fixToken ? (
          <Button size="sm" variant="secondary" onClick={onFix} aria-label={`Fix ${check.label}`}>
            Fix
          </Button>
        ) : (
          <Check className="ml-auto h-4 w-4 text-emerald-500/70" />
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Live mini-app preview                                               */
/* ------------------------------------------------------------------ */

const STATUS_VALUES: Record<string, string[]> = {
  status: ["active", "pending", "paid", "overdue", "draft"],
  stage: ["qualified", "proposal", "won", "negotiation"],
  priority: ["high", "normal", "low", "urgent"],
  channel: ["email", "chat", "web"],
  plan: ["pro", "team", "enterprise"],
  level: ["beginner", "intermediate", "advanced"],
};
const NAMES = ["Acme Corp", "Globex", "Initech", "Umbrella", "Hooli", "Stark Labs", "Wayne Ent.", "Soylent"];
const PEOPLE = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus T.", "Margaret H.", "Ken Thompson"];

function sampleValue(table: string, col: Table["columns"][number], row: number): string {
  const h = fnv1a(`${table}.${col.name}.${row}`);
  const name = col.name;
  if (STATUS_VALUES[name]) return STATUS_VALUES[name][h % STATUS_VALUES[name].length] ?? "active";
  if (/email/.test(name)) return `${["ops", "billing", "hello", "team"][h % 4]}@${(NAMES[h % NAMES.length] ?? "acme").toLowerCase().replace(/[^a-z]/g, "")}.io`;
  if (/(full_name|tenant_name)/.test(name)) return PEOPLE[h % PEOPLE.length] ?? "Ada Lovelace";
  if (name === "subject") return ["Can't log in", "Refund request", "API 500 error", "Upgrade plan"][h % 4] ?? "Help";
  if (name === "title") return `${["Intro to", "Advanced", "Q3", "Mastering", "Weekly"][h % 5]} ${toTitle(singularize(table))} ${row + 1}`;
  if (name === "slug") return `${singularize(table).replace(/_/g, "-")}-${row + 1}`;
  if (/(^name$|company|label|medication)/.test(name)) return NAMES[h % NAMES.length] ?? "Acme";
  if (/number/.test(name)) return `INV-${2400 + row}`;
  if (/cents/.test(name)) return `$${((h % 900000) / 100 + 40).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  switch (col.type) {
    case "boolean":
      return h % 2 ? "Yes" : "No";
    case "integer":
    case "bigint":
    case "numeric":
      return String(h % 100);
    case "date":
    case "timestamptz": {
      const d = new Date(Date.UTC(2025, 0, 6 + row * 3 + (h % 3)));
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    }
    case "uuid":
      return `#${(h % 0xffff).toString(16).padStart(4, "0")}`;
    case "jsonb":
      return "{…}";
    default:
      return `${toTitle(singularize(table))} ${row + 1}`;
  }
}

function previewColumns(table: Table): Table["columns"] {
  const skip = new Set(["id", "org_id", "created_at", "updated_at"]);
  const cols = table.columns.filter((c) => !skip.has(c.name) && !(c.type === "uuid" && c.references));
  return cols.slice(0, 4);
}

function MiniAppPreview({ tokens, view }: { tokens: DesignTokens; view: "dashboard" | "landing" }) {
  const { blueprint } = useBlueprint();
  const entities = blueprint.tables.filter((t) => !t.system);
  const [selected, setSelected] = useState(entities[0]?.name ?? "");
  const [extraRows, setExtraRows] = useState(0);
  const [query, setQuery] = useState("");
  const [banner, setBanner] = useState<string | null>(null);

  const table = entities.find((t) => t.name === selected) ?? entities[0];
  const font = FONT_PAIRINGS[tokens.fontPairing];
  const onPrimary = bestOnColor(tokens.primary);
  const r = tokens.radius;

  const root: CSSProperties = { background: tokens.surface, color: tokens.foreground, fontFamily: fontStack(font.body, "sans"), borderColor: tokens.border };
  const card: CSSProperties = { background: tokens.surfaceAlt, border: `1px solid ${tokens.border}`, borderRadius: r };
  const display: CSSProperties = { fontFamily: fontStack(font.display, "sans") };
  const primaryBtn: CSSProperties = { background: tokens.primary, color: onPrimary, borderRadius: r };

  const cols = table ? previewColumns(table) : [];
  const rowCount = 4 + extraRows;
  const rows = Array.from({ length: rowCount }, (_, i) => i).filter((i) => {
    if (!query || !table) return true;
    return cols.some((c) => sampleValue(table.name, c, i).toLowerCase().includes(query.toLowerCase()));
  });

  if (view === "landing") {
    return (
      <div className="overflow-hidden rounded-lg border" style={root}>
        <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: `1px solid ${tokens.border}` }}>
          <span className="text-base font-bold" style={display}>
            {blueprint.name}
          </span>
          <div className="flex items-center gap-5 text-sm">
            <span style={{ color: tokens.muted }}>Features</span>
            <span style={{ color: tokens.muted }}>Pricing</span>
            <span style={{ color: tokens.primary }}>Sign in</span>
          </div>
        </div>
        <div className="px-6 py-12 text-center">
          <span className="inline-block px-2 py-0.5 text-xs font-medium" style={{ border: `1px solid ${tokens.accent}`, color: tokens.accent, borderRadius: 999 }}>
            {blueprint.domain}
          </span>
          <h3 className="mx-auto mt-4 max-w-xl text-3xl font-bold leading-tight" style={display}>
            {blueprint.tagline}
          </h3>
          <p className="mx-auto mt-3 max-w-md text-sm" style={{ color: tokens.muted }}>
            Built on {entities.length} entities, row-level security and a typed API from day one.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button type="button" className="px-4 py-2 text-sm font-semibold" style={primaryBtn} onClick={() => setBanner("Trial started (preview)")}>
              Start free trial
            </button>
            <button type="button" className="px-4 py-2 text-sm font-semibold" style={{ border: `1px solid ${tokens.border}`, borderRadius: r, color: tokens.foreground }}>
              Book a demo
            </button>
          </div>
          {banner && (
            <p className="mt-3 text-xs" style={{ color: tokens.accent }}>
              {banner}
            </p>
          )}
        </div>
        <div className="grid gap-3 px-6 pb-8 sm:grid-cols-3">
          {entities.slice(0, 3).map((t) => (
            <div key={t.name} className="p-4" style={card}>
              <div className="mb-2 h-7 w-7" style={{ background: `${tokens.accent}22`, border: `1px solid ${tokens.accent}`, borderRadius: r }} />
              <p className="text-sm font-semibold" style={display}>
                {toTitle(t.name)}
              </p>
              <p className="mt-1 text-xs" style={{ color: tokens.muted }}>
                {t.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const bars = Array.from({ length: 12 }, (_, i) => 30 + (fnv1a(`${blueprint.slug}:${i}`) % 70));

  return (
    <div className="flex min-h-[440px] overflow-hidden rounded-lg border text-sm" style={root}>
      <aside className="hidden w-44 shrink-0 flex-col gap-1 p-3 sm:flex" style={{ background: tokens.surfaceAlt, borderRight: `1px solid ${tokens.border}` }}>
        <p className="mb-3 px-2 text-sm font-bold" style={display}>
          {blueprint.name}
        </p>
        {entities.map((t) => {
          const active = t.name === table?.name;
          return (
            <button
              key={t.name}
              type="button"
              onClick={() => {
                setSelected(t.name);
                setExtraRows(0);
                setQuery("");
              }}
              className="truncate px-2 py-1.5 text-left text-xs font-medium"
              style={{ borderRadius: r, background: active ? `${tokens.primary}1f` : "transparent", color: active ? tokens.primary : tokens.muted }}
            >
              {toTitle(t.name)}
            </button>
          );
        })}
      </aside>
      <div className="min-w-0 flex-1 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-lg font-bold" style={display}>
              {table ? toTitle(table.name) : "Dashboard"}
            </p>
            <p className="text-xs" style={{ color: tokens.muted }}>
              {table?.description}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 px-2 py-1.5 text-xs" style={{ border: `1px solid ${tokens.border}`, borderRadius: r, color: tokens.muted }}>
              <Search className="h-3.5 w-3.5" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="w-20 bg-transparent outline-none" style={{ color: tokens.foreground }} />
            </label>
            <button type="button" onClick={() => setExtraRows((n) => Math.min(n + 1, 6))} className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold" style={primaryBtn}>
              <Plus className="h-3.5 w-3.5" /> New {table ? singularize(table.name).replace(/_/g, " ") : "item"}
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3">
          {entities.slice(0, 3).map((t, i) => (
            <div key={t.name} className="p-3" style={card}>
              <p className="text-[11px]" style={{ color: tokens.muted }}>
                {toTitle(t.name)}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums" style={display}>
                {formatCompact(t.estimatedRows)}
              </p>
              <p className="text-[11px]" style={{ color: i === 2 ? tokens.accent : tokens.primary }}>
                ▲ {(fnv1a(t.name) % 18) + 2}% this month
              </p>
            </div>
          ))}
        </div>

        <div className="mt-3 p-3" style={card}>
          <div className="flex items-end gap-1.5" style={{ height: 64 }} aria-hidden>
            {bars.map((b, i) => (
              <div key={i} className="flex-1" style={{ height: `${b}%`, background: i === bars.length - 1 ? tokens.accent : `${tokens.primary}99`, borderRadius: Math.min(r, 4) }} />
            ))}
          </div>
        </div>

        {table && (
          <div className="mt-3 overflow-hidden" style={card}>
            <table className="w-full text-left text-xs">
              <thead>
                <tr style={{ color: tokens.muted, borderBottom: `1px solid ${tokens.border}` }}>
                  {cols.map((c) => (
                    <th key={c.name} className="px-3 py-2 font-medium">
                      {toTitle(c.name)}
                    </th>
                  ))}
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i} style={{ borderBottom: `1px solid ${tokens.border}` }}>
                    {cols.map((c) => {
                      const v = sampleValue(table.name, c, i);
                      const badge = STATUS_VALUES[c.name] !== undefined;
                      return (
                        <td key={c.name} className="px-3 py-2">
                          {badge ? (
                            <span className="px-1.5 py-0.5 text-[10px] font-medium" style={{ background: `${tokens.accent}1f`, color: tokens.accent, borderRadius: Math.min(r, 6) }}>
                              {v}
                            </span>
                          ) : (
                            <span style={{ color: c.sensitive ? tokens.muted : tokens.foreground }}>{c.sensitive && /ssn|mrn|tax|dob|birth/.test(c.name) ? "•••• " + v.slice(-2) : v}</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-right">
                      <span style={{ color: tokens.primary }}>View</span>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={cols.length + 1} className="px-3 py-6 text-center" style={{ color: tokens.muted }}>
                      No matches for “{query}”
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Organ                                                               */
/* ------------------------------------------------------------------ */

type ExportTab = "tailwind.config.ts" | "src/app/globals.css" | "design/tokens.json";

export function DesignStudio() {
  const { blueprint, mutate, readiness, files, notify } = useBlueprint();
  const [draft, setDraft] = useState<DesignTokens>(blueprint.design);
  const [view, setView] = useState<"dashboard" | "landing">("dashboard");
  const [exportTab, setExportTab] = useState<ExportTab>("tailwind.config.ts");
  const dirty = useRef(false);

  // External changes (preset load, reset) replace the draft unless the user is mid-edit.
  useEffect(() => {
    if (!dirty.current) setDraft(blueprint.design);
  }, [blueprint.design]);

  // Debounced commit: dragging a color picker produces one audit entry, not hundreds.
  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => {
      dirty.current = false;
      const changes = diffTokens(blueprint.design, draft);
      if (changes.length === 0) return;
      mutate((bp) => ({ ...bp, design: draft }), { category: "design", action: "Updated design tokens", detail: changes.join("; ") });
    }, 450);
    return () => clearTimeout(timer);
  }, [draft, blueprint.design, mutate]);

  const edit = (patch: Partial<DesignTokens>) => {
    dirty.current = true;
    setDraft((d) => ({ ...d, ...patch }));
  };

  const commitNow = (next: DesignTokens, action: string) => {
    dirty.current = false;
    setDraft(next);
    const changes = diffTokens(blueprint.design, next);
    if (changes.length === 0) return;
    mutate((bp) => ({ ...bp, design: next }), { category: "design", action, detail: changes.join("; ") });
  };

  const checks = useMemo(() => evaluateDesignContrast(draft), [draft]);
  const failing = checks.filter((c) => !c.passed && c.fixToken);
  const category = readiness.categories.find((c) => c.key === "design");
  const exportFile = findFile(files, exportTab);

  const fixOne = (check: ContrastPairCheck) => {
    if (!check.fixToken) return;
    const backgrounds = check.fixToken === "foreground" ? [draft.surface, draft.surfaceAlt] : [check.background];
    let color = draft[check.fixToken];
    for (const bg of backgrounds) color = adjustForContrast(color, bg, check.required + 0.05);
    commitNow({ ...draft, [check.fixToken]: color }, `Fixed contrast: ${check.label}`);
    notify(`${check.label}: ${draft[check.fixToken]} → ${color}`, "good");
  };

  return (
    <div className="space-y-6">
      <OrganHeader
        kicker="Organ 1 · Design / A11y · 15%"
        title="Design Studio"
        description="Edit design tokens with live WCAG 2.1 contrast math. The preview, the exported Tailwind config and the readiness score all follow your changes."
        score={category?.score}
        actions={
          failing.length > 0 ? (
            <Button
              variant="primary"
              onClick={() => {
                const fixed = autoFixContrast(draft);
                commitNow(fixed, `Auto-fixed ${failing.length} contrast failure${failing.length > 1 ? "s" : ""}`);
                notify(`Fixed ${failing.length} contrast failure${failing.length > 1 ? "s" : ""}.`, "good");
              }}
            >
              <Wand2 className="h-4 w-4" /> Auto-fix contrast ({failing.length})
            </Button>
          ) : (
            <Badge tone="good">All contrast pairs pass</Badge>
          )
        }
      />

      <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel title="Design tokens" icon={<Palette className="h-4 w-4" />}>
            <div className="space-y-3">
              {COLOR_FIELDS.map((f) => (
                <ColorField key={f.key} label={f.label} hint={f.hint} value={draft[f.key]} onChange={(hex) => edit({ [f.key]: hex } as Partial<DesignTokens>)} />
              ))}
              <div className="border-t border-zinc-800 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200">Border radius</span>
                  <span className="font-mono text-zinc-400">{draft.radius}px</span>
                </div>
                <input type="range" min={0} max={24} step={1} value={draft.radius} onChange={(e) => edit({ radius: Number(e.target.value) })} className="mt-2 w-full" aria-label="Border radius" />
                <div className="mt-2 flex gap-2">
                  {[0, 4, 8, 12, 16, 24].map((rv) => (
                    <button key={rv} type="button" onClick={() => edit({ radius: rv })} className={cn("h-7 flex-1 border text-[10px]", draft.radius === rv ? "border-lime-400/60 text-lime-300" : "border-zinc-700 text-zinc-500")} style={{ borderRadius: rv }}>
                      {rv}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block border-t border-zinc-800 pt-3">
                <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                  <Type className="h-3.5 w-3.5" /> Font pairing
                </span>
                <select value={draft.fontPairing} onChange={(e) => edit({ fontPairing: e.target.value as FontPairing })} className={cn(inputClass, "mt-2")}>
                  {Object.values(FONT_PAIRINGS).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </Panel>

          <Panel title="Quick palettes">
            <div className="grid grid-cols-2 gap-2">
              {QUICK_PALETTES.map((p) => (
                <button key={p.name} type="button" onClick={() => commitNow({ ...draft, ...p.tokens }, `Applied palette ${p.name}`)} className="rounded-md border border-zinc-800 p-2 text-left transition-colors hover:border-zinc-600">
                  <div className="flex h-5 overflow-hidden rounded">
                    {(["surface", "surfaceAlt", "primary", "accent", "foreground"] as const).map((k) => (
                      <span key={k} className="flex-1" style={{ background: p.tokens[k] }} />
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-400">{p.name}</p>
                </button>
              ))}
            </div>
          </Panel>
        </div>

        <div className="min-w-0 space-y-6">
          <Panel
            title="Live mini-app preview"
            icon={<Monitor className="h-4 w-4" />}
            subtitle={`${blueprint.name} · ${blueprint.tables.filter((t) => !t.system).length} entities · ${FONT_PAIRINGS[draft.fontPairing].label}`}
            actions={
              <Segmented
                size="sm"
                value={view}
                onChange={setView}
                options={[
                  { value: "dashboard", label: <span className="inline-flex items-center gap-1"><LayoutDashboard className="h-3 w-3" /> Dashboard</span> },
                  { value: "landing", label: "Landing" },
                ]}
              />
            }
          >
            <MiniAppPreview key={blueprint.id + blueprint.createdAt} tokens={draft} view={view} />
          </Panel>

          <Panel title="WCAG 2.1 contrast matrix" subtitle="Relative luminance per SC 1.4.3 / 1.4.6 / 1.4.11" actions={<Badge tone={failing.length ? "bad" : "good"}>{checks.filter((c) => c.passed).length}/{checks.length} pass</Badge>}>
            <div className="divide-y divide-zinc-800">
              {checks.map((c) => (
                <ContrastRow key={c.id} check={c} onFix={() => fixOne(c)} />
              ))}
            </div>
          </Panel>
        </div>
      </div>

      <Panel
        title="Export"
        subtitle="Generated from the committed tokens. These are the same files the .zip export contains."
        actions={
          <Segmented<ExportTab>
            size="sm"
            value={exportTab}
            onChange={setExportTab}
            options={[
              { value: "tailwind.config.ts", label: "tailwind.config.ts" },
              { value: "src/app/globals.css", label: "CSS variables" },
              { value: "design/tokens.json", label: "tokens.json" },
            ]}
          />
        }
      >
        {exportFile ? (
          <CodeBlock code={exportFile.content} path={exportFile.path} language={exportFile.language} maxHeight={360} />
        ) : (
          <p className="flex items-center gap-2 text-sm text-zinc-500">
            <X className="h-4 w-4" /> File not generated.
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          <span>Primary hover:</span>
          <span className="inline-block h-4 w-8 rounded border border-zinc-700" style={{ background: shade(draft.primary, 0.12) }} />
          <span className="font-mono">{shade(draft.primary, 0.12)}</span>
          <span className="ml-3">On-primary (auto):</span>
          <span className="inline-block h-4 w-8 rounded border border-zinc-700" style={{ background: bestOnColor(draft.primary) }} />
          <span className="font-mono">{bestOnColor(draft.primary)}</span>
        </div>
      </Panel>
    </div>
  );
}
