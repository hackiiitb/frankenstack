"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Bot,
  Cpu,
  Database,
  FileCode2,
  Globe,
  HardDrive,
  KeyRound,
  Lock,
  LockOpen,
  Plus,
  Route,
  Server,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { ApiResource, ApiSettings, ProjectBlueprint, SecurityCheckId, SecurityHeaders } from "@/types/blueprint";
import { useBlueprint } from "@/context/BlueprintContext";
import { routeFile } from "@/lib/engines/securityEngine";
import { Badge, Button, CodeBlock, OrganHeader, Panel, StatusDot, TONE_STROKE, TONE_TEXT, Toggle, cn, inputClass, type Tone } from "@/components/ui";
import type { OrganKey } from "@/components/Shell";

/* ------------------------------------------------------------------ */
/* Architecture flow diagram                                           */
/* ------------------------------------------------------------------ */

interface FlowNode {
  id: string;
  label: string;
  sub: string;
  icon: ReactNode;
  health: Tone;
  issues: string[];
  organ: OrganKey;
}

function worst(tones: Tone[]): Tone {
  if (tones.includes("bad")) return "bad";
  if (tones.includes("warn")) return "warn";
  if (tones.every((t) => t === "neutral")) return "neutral";
  return "good";
}

function useFlowNodes(): { main: FlowNode[]; data: FlowNode[] } {
  const { blueprint: bp, security, pending } = useBlueprint();
  return useMemo(() => {
    const byCheck = (id: SecurityCheckId) => security.findings.filter((f) => f.checkId === id);
    const tone = (n: number, sev: Tone = "bad"): Tone => (n > 0 ? sev : "good");
    const s = bp.api.settings;

    const cors = byCheck("wildcard-cors");
    const headers = byCheck("missing-security-headers");
    const edgeIssues = [
      ...(!s.edgeMiddleware ? ["Middleware disabled: no CORS allow-list or headers at the edge"] : []),
      ...cors.map((f) => f.title),
      ...headers.map((f) => f.title),
    ];
    const edge: FlowNode = {
      id: "edge",
      label: "Edge Middleware",
      sub: `CORS ${s.corsOrigins.includes("*") ? "*" : `${s.corsOrigins.length} origin${s.corsOrigins.length === 1 ? "" : "s"}`} · headers`,
      icon: <Globe className="h-4 w-4" />,
      health: !s.edgeMiddleware ? "bad" : worst([tone(cors.length), tone(headers.length, "warn")]),
      issues: edgeIssues,
      organ: "security",
    };

    const unauth = byCheck("unauth-mutation");
    const auth: FlowNode = {
      id: "auth",
      label: "Auth / RBAC",
      sub: `${bp.stack.database === "supabase" ? "Supabase Auth" : "JWT session"} · ${s.rbac ? `${bp.roles.length} roles` : "RBAC off"}`,
      icon: <KeyRound className="h-4 w-4" />,
      health: worst([tone(unauth.length), s.rbac ? "good" : "warn"]),
      issues: [...unauth.map((f) => f.title), ...(!s.rbac ? ["RBAC disabled: every signed-in user can call every route"] : [])],
      organ: "security",
    };

    const zod = byCheck("missing-zod");
    const rate = byCheck("missing-rate-limit");
    const routes: FlowNode = {
      id: "routes",
      label: "Typed API Routes",
      sub: `${bp.api.resources.length} resources · Zod · rate limit`,
      icon: <Route className="h-4 w-4" />,
      health: worst([tone(zod.length), tone(rate.length, "warn")]),
      issues: [...zod.map((f) => f.title), ...rate.map((f) => f.title)],
      organ: "api",
    };

    const rls = byCheck("missing-rls");
    const dbNode: FlowNode = {
      id: "db",
      label: bp.stack.database === "supabase" ? "Supabase Postgres" : "PostgreSQL",
      sub: `${bp.tables.length} tables · RLS ${bp.tables.filter((t) => t.rlsEnabled).length}/${bp.tables.length}`,
      icon: <Database className="h-4 w-4" />,
      health: worst([tone(rls.length), pending.downtime > 0 ? "bad" : pending.warning > 0 ? "warn" : "good"]),
      issues: [
        ...rls.map((f) => f.title),
        ...pending.simulations.filter((m) => m.effectiveRisk !== "safe").map((m) => `Pending migration (${m.effectiveRisk}): ${m.label}`),
      ],
      organ: "database",
    };

    const cache: FlowNode = {
      id: "cache",
      label: "Redis Cache",
      sub: s.cacheLayer ? "Read-through, 60s TTL" : "Disabled",
      icon: <HardDrive className="h-4 w-4" />,
      health: s.cacheLayer ? "good" : "neutral",
      issues: s.cacheLayer ? [] : ["Cache layer off: every read hits Postgres"],
      organ: "api",
    };

    const data: FlowNode[] = [dbNode, cache];
    if (bp.ai.enabled) {
      const inj = byCheck("prompt-injection");
      data.push({
        id: "llm",
        label: "LLM Provider",
        sub: `${bp.ai.provider} · ${bp.ai.model || "default"}`,
        icon: <Bot className="h-4 w-4" />,
        health: tone(inj.length),
        issues: inj.map((f) => f.title),
        organ: "security",
      });
    }

    const client: FlowNode = { id: "client", label: "Client", sub: "Browser · mobile · SDK", icon: <Cpu className="h-4 w-4" />, health: "good", issues: [], organ: "design" };
    return { main: [client, edge, auth, routes], data };
  }, [bp, security, pending]);
}

function NodeCard({ node, selected, onSelect }: { node: FlowNode; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "relative w-full min-w-[150px] rounded-md border bg-zinc-950 px-3 py-2.5 text-left transition-colors",
        selected ? "border-lime-400/50 shadow-stitch" : "border-zinc-800 hover:border-zinc-600",
      )}
    >
      <div className="flex items-center gap-2">
        <span className={TONE_TEXT[node.health]}>{node.icon}</span>
        <span className="truncate text-xs font-semibold text-zinc-100">{node.label}</span>
        <StatusDot tone={node.health} pulse={node.health === "bad"} className="ml-auto" />
      </div>
      <p className="mt-1 truncate font-mono text-[10px] text-zinc-500">{node.sub}</p>
      {node.issues.length > 0 && <p className={cn("mt-1 text-[10px]", TONE_TEXT[node.health === "neutral" ? "neutral" : node.health])}>{node.issues.length} issue{node.issues.length > 1 ? "s" : ""}</p>}
    </button>
  );
}

function Connector({ tone }: { tone: Tone }) {
  return (
    <svg width="36" height="12" viewBox="0 0 36 12" className="hidden shrink-0 md:block" aria-hidden>
      <line x1="0" y1="6" x2="30" y2="6" stroke={TONE_STROKE[tone]} strokeWidth="1.5" className="flow-dash" />
      <path d="M30 2 L36 6 L30 10 Z" fill={TONE_STROKE[tone]} />
    </svg>
  );
}

function ArchitectureFlow({ onNavigate }: { onNavigate: (k: OrganKey) => void }) {
  const { main, data } = useFlowNodes();
  const [selectedId, setSelectedId] = useState("routes");
  const all = [...main, ...data];
  const selected = all.find((n) => n.id === selectedId) ?? main[0];

  return (
    <Panel title="Architecture flow" icon={<Server className="h-4 w-4" />} subtitle="Health badges are computed live from the Security and Database organs">
      <div className="code-scroll overflow-x-auto pb-2">
        <div className="flex min-w-[860px] items-center">
          {main.map((n, i) => (
            <div key={n.id} className="flex flex-1 items-center">
              <NodeCard node={n} selected={selectedId === n.id} onSelect={() => setSelectedId(n.id)} />
              {i < main.length - 1 && <Connector tone={main[i + 1]?.health === "neutral" ? "neutral" : main[i + 1]?.health ?? "good"} />}
            </div>
          ))}
          <svg width="40" height={data.length * 72} viewBox={`0 0 40 ${data.length * 72}`} className="shrink-0" aria-hidden>
            {data.map((d, i) => {
              const y = 36 + i * 72;
              const mid = (data.length * 72) / 2;
              return <path key={d.id} d={`M0 ${mid} C 20 ${mid}, 20 ${y}, 40 ${y}`} fill="none" stroke={TONE_STROKE[d.health]} strokeWidth="1.5" className="flow-dash" />;
            })}
          </svg>
          <div className="flex w-[190px] shrink-0 flex-col gap-3">
            {data.map((n) => (
              <NodeCard key={n.id} node={n} selected={selectedId === n.id} onSelect={() => setSelectedId(n.id)} />
            ))}
          </div>
        </div>
      </div>
      {selected && (
        <div className="mt-4 rounded-md border border-zinc-800 bg-zinc-950/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-zinc-100">{selected.label}</p>
            {selected.organ !== "design" && selected.organ !== "api" && (
              <Button size="sm" variant="ghost" onClick={() => onNavigate(selected.organ)}>
                Open {selected.organ === "security" ? "Security Immune" : "DB Time-Traveler"} <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
          {selected.issues.length === 0 ? (
            <p className="mt-1 text-xs text-emerald-400">Healthy. No open issues on this layer.</p>
          ) : (
            <ul className="mt-2 space-y-1">
              {selected.issues.map((issue) => (
                <li key={issue} className="flex gap-2 text-xs text-zinc-300">
                  <StatusDot tone={selected.health === "neutral" ? "neutral" : selected.health} className="mt-1" />
                  {issue}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Global controls                                                     */
/* ------------------------------------------------------------------ */

type ResourceFlag = "zodValidation" | "rateLimited" | "authMutations" | "publicRead" | "promptGuard";

function setAllResources(bp: ProjectBlueprint, flag: ResourceFlag, value: boolean): ProjectBlueprint {
  return { ...bp, api: { ...bp.api, resources: bp.api.resources.map((r) => (flag === "promptGuard" && r.kind !== "agent" ? r : { ...r, [flag]: value })) } };
}

function setSettings(bp: ProjectBlueprint, patch: Partial<ApiSettings>): ProjectBlueprint {
  return { ...bp, api: { ...bp.api, settings: { ...bp.api.settings, ...patch } } };
}

function coverage(resources: ApiResource[], flag: ResourceFlag): { on: number; total: number } {
  const relevant = flag === "promptGuard" ? resources.filter((r) => r.kind === "agent") : resources;
  return { on: relevant.filter((r) => r[flag]).length, total: relevant.length };
}

function CorsEditor() {
  const { blueprint, mutate } = useBlueprint();
  const [origin, setOrigin] = useState("");
  const origins = blueprint.api.settings.corsOrigins;
  const add = () => {
    const value = origin.trim().replace(/\/+$/, "");
    if (!value) return;
    if (value !== "*" && !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(value)) return;
    if (origins.includes(value)) return;
    mutate((bp) => setSettings(bp, { corsOrigins: [...origins, value] }), { category: "api", action: "Added CORS origin", detail: value });
    setOrigin("");
  };
  return (
    <div>
      <p className="text-sm text-zinc-200">CORS allow-list</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {origins.map((o) => (
          <span key={o} className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px]", o === "*" ? "border-rose-500/40 bg-rose-500/10 text-rose-300" : "border-zinc-700 text-zinc-300")}>
            {o}
            <button
              type="button"
              aria-label={`Remove ${o}`}
              className="text-zinc-500 hover:text-zinc-200"
              onClick={() => mutate((bp) => setSettings(bp, { corsOrigins: origins.filter((x) => x !== o) }), { category: "api", action: "Removed CORS origin", detail: o })}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </span>
        ))}
        {origins.length === 0 && <span className="text-[11px] text-zinc-500">No cross-origin access (same-origin only)</span>}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
          }}
          placeholder="https://admin.example.com"
          className={cn(inputClass, "py-1 font-mono text-xs")}
        />
        <Button size="sm" onClick={add} aria-label="Add origin">
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

function GlobalControls() {
  const { blueprint, mutate } = useBlueprint();
  const s = blueprint.api.settings;
  const resources = blueprint.api.resources;
  const [rpm, setRpm] = useState(s.rateLimitPerMinute);
  const [lastRpm, setLastRpm] = useState(s.rateLimitPerMinute);
  if (lastRpm !== s.rateLimitPerMinute) {
    setLastRpm(s.rateLimitPerMinute);
    setRpm(s.rateLimitPerMinute);
  }

  const flagToggle = (flag: ResourceFlag, label: string, description: string) => {
    const c = coverage(resources, flag);
    if (c.total === 0) return null;
    const allOn = c.on === c.total;
    return (
      <Toggle
        checked={allOn}
        onChange={(v) => mutate((bp) => setAllResources(bp, flag, v), { category: "api", action: `${v ? "Enabled" : "Disabled"} ${label}`, detail: `${label} ${v ? "on" : "off"} for all ${c.total} resources` })}
        label={
          <span className="flex items-center gap-2">
            {label}
            {!allOn && c.on > 0 && <Badge tone="warn">partial {c.on}/{c.total}</Badge>}
          </span>
        }
        description={description}
      />
    );
  };

  const commitRpm = () => {
    if (rpm === s.rateLimitPerMinute) return;
    mutate((bp) => setSettings(bp, { rateLimitPerMinute: rpm }), { category: "api", action: "Changed rate limit", detail: `${s.rateLimitPerMinute} → ${rpm} requests/min per identity` });
  };

  const headerToggle = (key: keyof SecurityHeaders, label: string) => (
    <label key={key} className="flex items-center gap-2 text-xs text-zinc-300">
      <input
        type="checkbox"
        checked={s.securityHeaders[key]}
        onChange={(e) => mutate((bp) => setSettings(bp, { securityHeaders: { ...s.securityHeaders, [key]: e.target.checked } }), { category: "api", action: `${e.target.checked ? "Enabled" : "Disabled"} ${label} header`, detail: label })}
        className="h-3.5 w-3.5 accent-lime-400"
      />
      {label}
    </label>
  );

  return (
    <Panel title="Middleware & policy toggles" icon={<ShieldCheck className="h-4 w-4" />} subtitle="Every switch regenerates code and rescores readiness">
      <div className="space-y-4">
        {flagToggle("rateLimited", "Enable Rate Limiting", "Sliding-window limiter on every route handler")}
        <div className="pl-1">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>Budget per identity</span>
            <span className="font-mono text-zinc-200">{rpm} req/min</span>
          </div>
          <input type="range" min={20} max={600} step={10} value={rpm} onChange={(e) => setRpm(Number(e.target.value))} onPointerUp={commitRpm} onKeyUp={commitRpm} onBlur={commitRpm} className="mt-1 w-full" aria-label="Rate limit per minute" />
        </div>
        {flagToggle("zodValidation", "Enforce Zod Validation", "Strict body schemas that reject server-owned fields")}
        {flagToggle("authMutations", "Require auth on writes", "POST/PATCH/DELETE call requireSession()")}
        <Toggle
          checked={s.rbac}
          onChange={(v) => mutate((bp) => setSettings(bp, { rbac: v }), { category: "api", action: `${v ? "Enabled" : "Disabled"} RBAC`, detail: `Role checks ${v ? "enforced" : "removed"} on all routes (${blueprint.roles.join(", ")})` })}
          label="Enable RBAC"
          description={`requireRole() with ${blueprint.roles.length} roles: ${blueprint.roles.join(", ")}`}
        />
        {flagToggle("promptGuard", "Prompt-injection guard", "Sanitize and isolate user text on agent routes")}
        <Toggle
          checked={s.edgeMiddleware}
          onChange={(v) => mutate((bp) => setSettings(bp, { edgeMiddleware: v }), { category: "api", action: `${v ? "Enabled" : "Disabled"} edge middleware`, detail: "src/middleware.ts" })}
          label="Edge middleware"
          description="CORS allow-list and security headers at the edge"
        />
        <Toggle
          checked={s.cacheLayer}
          onChange={(v) => mutate((bp) => setSettings(bp, { cacheLayer: v }), { category: "api", action: `${v ? "Enabled" : "Disabled"} cache layer`, detail: "Redis read-through cache" })}
          label="Redis cache layer"
          description="Read-through cache in front of Postgres"
          tone="info"
        />
        <div className="border-t border-zinc-800 pt-3">
          <p className="text-sm text-zinc-200">Security headers</p>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {headerToggle("csp", "CSP")}
            {headerToggle("hsts", "HSTS")}
            {headerToggle("frameOptions", "X-Frame-Options")}
            {headerToggle("contentTypeOptions", "nosniff")}
            {headerToggle("referrerPolicy", "Referrer-Policy")}
          </div>
        </div>
        <div className="border-t border-zinc-800 pt-3">
          <CorsEditor />
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Resources + code inspector                                          */
/* ------------------------------------------------------------------ */

function FlagButton({ on, label, onClick, disabled, badWhenOff = true }: { on: boolean; label: string; onClick: () => void; disabled?: boolean; badWhenOff?: boolean }) {
  if (disabled) return <span className="text-center text-[10px] text-zinc-700">-</span>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-pressed={on}
      aria-label={label}
      title={label}
      className={cn(
        "mx-auto flex h-6 w-6 items-center justify-center rounded border transition-colors",
        on ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : badWhenOff ? "border-rose-500/30 bg-rose-500/10 text-rose-300" : "border-zinc-700 text-zinc-500",
      )}
    >
      {on ? "✓" : "✗"}
    </button>
  );
}

function ResourceTable({ selectedId, onSelect }: { selectedId: string; onSelect: (id: string) => void }) {
  const { blueprint, mutate, security } = useBlueprint();
  const toggle = (r: ApiResource, flag: ResourceFlag) => {
    const value = !r[flag];
    mutate((bp) => ({ ...bp, api: { ...bp.api, resources: bp.api.resources.map((x) => (x.id === r.id ? { ...x, [flag]: value } : x)) } }), {
      category: "api",
      action: `${value ? "Enabled" : "Disabled"} ${flag} on ${r.path}`,
      detail: routeFile(r),
    });
  };
  return (
    <div className="code-scroll overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-xs">
        <thead className="text-[10px] uppercase tracking-wider text-zinc-500">
          <tr className="border-b border-zinc-800">
            <th className="py-2 pr-2 font-medium">Route</th>
            <th className="px-2 py-2 font-medium">Methods</th>
            <th className="px-2 py-2 text-center font-medium">Auth</th>
            <th className="px-2 py-2 text-center font-medium">Zod</th>
            <th className="px-2 py-2 text-center font-medium">Rate</th>
            <th className="px-2 py-2 text-center font-medium">Public GET</th>
            <th className="px-2 py-2 text-center font-medium">Guard</th>
            <th className="py-2 pl-2 text-right font-medium">Findings</th>
          </tr>
        </thead>
        <tbody>
          {blueprint.api.resources.map((r) => {
            const findings = security.findings.filter((f) => f.subject === r.id).length;
            return (
              <tr key={r.id} onClick={() => onSelect(r.id)} className={cn("cursor-pointer border-b border-zinc-800/70 transition-colors", selectedId === r.id ? "bg-lime-400/5" : "hover:bg-zinc-800/30")}>
                <td className="py-2 pr-2">
                  <div className="flex items-center gap-2">
                    {r.kind === "agent" ? <Bot className="h-3.5 w-3.5 text-amber-300" /> : <FileCode2 className="h-3.5 w-3.5 text-zinc-500" />}
                    <span className="font-mono text-zinc-200">{r.path}</span>
                  </div>
                </td>
                <td className="px-2 py-2">
                  <div className="flex flex-wrap gap-1">
                    {r.methods.map((m) => (
                      <Badge key={m} tone={m === "GET" ? "info" : m === "DELETE" ? "bad" : "neutral"} className="font-mono">
                        {m}
                      </Badge>
                    ))}
                  </div>
                </td>
                <td className="px-2 py-2">
                  <FlagButton on={r.authMutations} label="Require auth on writes" onClick={() => toggle(r, "authMutations")} />
                </td>
                <td className="px-2 py-2">
                  <FlagButton on={r.zodValidation} label="Zod validation" onClick={() => toggle(r, "zodValidation")} />
                </td>
                <td className="px-2 py-2">
                  <FlagButton on={r.rateLimited} label="Rate limited" onClick={() => toggle(r, "rateLimited")} />
                </td>
                <td className="px-2 py-2">
                  <FlagButton on={r.publicRead} label="Public reads" onClick={() => toggle(r, "publicRead")} disabled={r.kind === "agent"} badWhenOff={false} />
                </td>
                <td className="px-2 py-2">
                  <FlagButton on={r.promptGuard} label="Prompt guard" onClick={() => toggle(r, "promptGuard")} disabled={r.kind !== "agent"} />
                </td>
                <td className="py-2 pl-2 text-right">{findings > 0 ? <Badge tone="bad">{findings}</Badge> : <Badge tone="good">0</Badge>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const SHARED_FILES = ["src/middleware.ts", "src/lib/auth.ts", "src/lib/rate-limit.ts", "src/lib/api/handler.ts", "src/lib/db.ts", "src/lib/env.ts", "src/app/api/health/route.ts"];

function CodeInspector({ resource }: { resource: ApiResource | undefined }) {
  const { files, blueprint } = useBlueprint();
  const routeFiles = useMemo(() => {
    if (!resource) return [];
    if (resource.kind === "agent") return [`src/app${resource.path}/route.ts`, "src/lib/ai/prompt-guard.ts", "src/lib/ai/llm.ts"];
    return [`src/app${resource.path}/route.ts`, `src/app${resource.path}/[id]/route.ts`, `src/lib/validation/${resource.entity}.ts`];
  }, [resource]);
  const [chosen, setChosen] = useState<string | null>(null);
  const available = new Set(files.map((f) => f.path));
  const active = chosen && available.has(chosen) && (routeFiles.includes(chosen) || SHARED_FILES.includes(chosen)) ? chosen : routeFiles[0] ?? SHARED_FILES[0];
  const file = files.find((f) => f.path === active);

  const item = (path: string) =>
    available.has(path) && (
      <button
        key={path}
        type="button"
        onClick={() => setChosen(path)}
        className={cn("flex w-full items-center gap-1.5 truncate rounded px-2 py-1 text-left font-mono text-[11px]", active === path ? "bg-zinc-800 text-zinc-50" : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-200")}
        title={path}
      >
        <FileCode2 className="h-3 w-3 shrink-0 text-zinc-500" />
        <span className="truncate">{path.replace(/^src\//, "")}</span>
      </button>
    );

  return (
    <div className="grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)]">
      <div className="space-y-3 rounded-md border border-zinc-800 bg-zinc-950 p-2">
        <div>
          <p className="px-2 pb-1 text-[10px] uppercase tracking-wider text-zinc-500">{resource ? resource.path : "Route"}</p>
          {routeFiles.map(item)}
        </div>
        <div>
          <p className="px-2 pb-1 text-[10px] uppercase tracking-wider text-zinc-500">Shared</p>
          {SHARED_FILES.map(item)}
        </div>
        <p className="px-2 text-[10px] text-zinc-600">{blueprint.api.resources.length * 2 + SHARED_FILES.length}+ generated files</p>
      </div>
      {file ? <CodeBlock code={file.content} path={file.path} language={file.language} maxHeight={520} /> : <p className="text-sm text-zinc-500">Select a file.</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Organ                                                               */
/* ------------------------------------------------------------------ */

export function ApiArchitect({ onNavigate }: { onNavigate: (key: OrganKey) => void }) {
  const { blueprint, readiness } = useBlueprint();
  const [selectedId, setSelectedId] = useState(blueprint.api.resources[0]?.id ?? "");
  const resource = blueprint.api.resources.find((r) => r.id === selectedId) ?? blueprint.api.resources[0];
  const category = readiness.categories.find((c) => c.key === "api");
  const unprotected = blueprint.api.resources.filter((r) => !r.authMutations).length;

  return (
    <div className="space-y-6">
      <OrganHeader
        kicker="Organ 2 · API / Backend · 20%"
        title="Backend & API Architect"
        description="Next.js App Router handlers, Zod schemas, auth, RBAC and rate-limit middleware are generated for every entity. Flip a switch and the code below is regenerated."
        score={category?.score}
        actions={unprotected > 0 ? <Badge tone="bad"><LockOpen className="h-3 w-3" /> {unprotected} open write route{unprotected > 1 ? "s" : ""}</Badge> : <Badge tone="good"><Lock className="h-3 w-3" /> All writes authenticated</Badge>}
      />

      <ArchitectureFlow onNavigate={onNavigate} />

      <div className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
        <GlobalControls />
        <div className="min-w-0 space-y-6">
          <Panel title="API resources" icon={<Route className="h-4 w-4" />} subtitle="Click a row to inspect its code. Click a cell to toggle it for that route.">
            <ResourceTable selectedId={resource?.id ?? ""} onSelect={setSelectedId} />
          </Panel>
          {category && (
            <Panel title="API readiness checks">
              <div className="grid gap-2 sm:grid-cols-2">
                {category.checks.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs">
                    <span className="flex items-center gap-2 text-zinc-300">
                      <StatusDot tone={c.value >= 1 ? "good" : c.value > 0 ? "warn" : "bad"} />
                      {c.label}
                    </span>
                    <span className="font-mono text-zinc-500">{c.detail}</span>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </div>

      <Panel title="Generated code" icon={<FileCode2 className="h-4 w-4" />} subtitle="Lines flagged by the security scanner are highlighted">
        <CodeInspector key={resource?.id} resource={resource} />
      </Panel>
    </div>
  );
}
