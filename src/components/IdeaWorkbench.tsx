"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Bot, Boxes, Cloud, Container, Database, Layers, Loader2, Receipt, Sparkles, Stethoscope, Table2, Wand2 } from "lucide-react";
import type { PresetId, StackPreferences } from "@/types/blueprint";
import { useBlueprint } from "@/context/BlueprintContext";
import { PRESETS } from "@/data/presets";
import { analyzePrompt } from "@/lib/engines/synthesizer";
import { Badge, Button, OrganHeader, Panel, ProgressBar, Segmented, StatusDot, TONE_TEXT, cn, inputClass, scoreTone, type Tone } from "@/components/ui";
import type { OrganKey } from "@/components/Shell";

const SAMPLE_PROMPTS = [
  "Multi-tenant B2B invoice tracker with Stripe payments",
  "HIPAA telehealth platform for clinics with appointments and prescriptions",
  "AI helpdesk for SaaS teams with ticket triage and reply drafting",
  "Course marketplace where instructors sell lessons to students",
  "Fleet logistics dashboard tracking shipments and vehicles",
  "Property management portal for landlords with leases and documents",
];

const PRESET_ICON: Record<PresetId, ReactNode> = {
  invoiceflow: <Receipt className="h-4 w-4" />,
  carevault: <Stethoscope className="h-4 w-4" />,
  supportpilot: <Bot className="h-4 w-4" />,
};

type Tenancy = "auto" | "on" | "off";

function StackChip({ active, locked, onClick, icon, label, hint }: { active: boolean; locked?: boolean; onClick?: () => void; icon: ReactNode; label: string; hint: string }) {
  return (
    <button
      type="button"
      onClick={locked ? undefined : onClick}
      aria-pressed={active}
      disabled={locked}
      title={hint}
      className={cn(
        "flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors",
        active ? "border-lime-400/40 bg-lime-400/10 text-zinc-50" : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200",
        locked && "cursor-default",
      )}
    >
      <span className={active ? "text-lime-300" : "text-zinc-500"}>{icon}</span>
      <span className="leading-tight">
        <span className="block font-medium">{label}</span>
        <span className="block text-2xs text-zinc-500">{locked ? "Required" : hint}</span>
      </span>
    </button>
  );
}

export function IdeaWorkbench({ onNavigate }: { onNavigate: (key: OrganKey) => void }) {
  const { blueprint, readiness, security, pending, files, stitch, stitching, loadPreset, hydrated, settings } = useBlueprint();

  const [prompt, setPrompt] = useState(blueprint.prompt);
  const [name, setName] = useState("");
  const [stack, setStack] = useState<StackPreferences>(blueprint.stack);
  const [tenancy, setTenancy] = useState<Tenancy>("auto");
  const syncedFor = useRef<string | null>(null);

  // Seed the form from the live blueprint after hydration and whenever a
  // different blueprint is stitched or loaded (presets carry their own stack).
  useEffect(() => {
    if (!hydrated) return;
    const key = `${blueprint.id}:${blueprint.createdAt}`;
    if (syncedFor.current === key) return;
    syncedFor.current = key;
    setPrompt(blueprint.prompt);
    setStack(blueprint.stack);
  }, [hydrated, blueprint.id, blueprint.createdAt, blueprint.prompt, blueprint.stack]);

  const analysis = useMemo(() => analyzePrompt(prompt), [prompt]);
  const multiTenant = tenancy === "auto" ? analysis.multiTenant : tenancy === "on";

  const onStitch = async () => {
    const result = await stitch({ prompt, name: name.trim() || undefined, stack, multiTenant });
    if (result.reason !== "empty-prompt") setName("");
  };

  const domainTables = blueprint.tables.filter((t) => !t.system);
  const verdictTone: Tone = readiness.verdict === "go" ? "good" : readiness.verdict === "conditional" ? "warn" : "bad";

  return (
    <div className="space-y-6">
      <OrganHeader
        title="Idea Workbench"
        description="Describe any SaaS idea, choose your stack and stitch a complete blueprint. All five organs read the same blueprint and update together."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* Intake */}
        <Panel title="Describe your SaaS" icon={<Wand2 className="h-4 w-4" />} subtitle="Same input, same blueprint, every time">
          <div className="space-y-4">
            <label className="block">
              <span className="sr-only">App description</span>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value.slice(0, 2000))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void onStitch();
                }}
                rows={4}
                placeholder="e.g. Multi-tenant B2B invoice tracker for agencies with Stripe payments"
                className={cn(inputClass, "resize-y text-[0.9375rem] leading-relaxed")}
              />
            </label>

            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPrompt(p)}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-2xs text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-zinc-400">Product name (optional)</span>
                <input value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} placeholder="Auto-generated from the prompt" className={inputClass} />
              </label>
              <div className="space-y-1">
                <span className="block text-xs font-medium text-zinc-400">Tenancy</span>
                <Segmented<Tenancy>
                  value={tenancy}
                  onChange={setTenancy}
                  options={[
                    { value: "auto", label: `Auto (${analysis.multiTenant ? "multi" : "single"})` },
                    { value: "on", label: "Multi" },
                    { value: "off", label: "Single" },
                  ]}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-zinc-400">Stack preferences</span>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
                <StackChip active locked icon={<Layers className="h-4 w-4" />} label="Next.js" hint="App Router" />
                <StackChip active={stack.database === "postgresql"} onClick={() => setStack((s) => ({ ...s, database: "postgresql" }))} icon={<Database className="h-4 w-4" />} label="PostgreSQL" hint="postgres.js + RLS" />
                <StackChip active={stack.database === "supabase"} onClick={() => setStack((s) => ({ ...s, database: "supabase" }))} icon={<Boxes className="h-4 w-4" />} label="Supabase" hint="auth.uid() RLS" />
                <StackChip active={stack.docker} onClick={() => setStack((s) => ({ ...s, docker: !s.docker }))} icon={<Container className="h-4 w-4" />} label="Docker" hint="Multi-stage image" />
                <StackChip active={stack.aws} onClick={() => setStack((s) => ({ ...s, aws: !s.aws }))} icon={<Cloud className="h-4 w-4" />} label="AWS" hint={stack.aws ? "Terraform + FinOps" : "Off: Vercel"} />
              </div>
            </div>

            {/* Live detection */}
            <div className="rounded-md border border-dashed border-zinc-800 bg-zinc-950/60 p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-zinc-500">Detected</span>
                <Badge tone="bolt">{analysis.domainLabel}</Badge>
                <Badge tone={multiTenant ? "info" : "neutral"}>{multiTenant ? "multi-tenant" : "single-tenant"}</Badge>
                {analysis.ai && <Badge tone="warn">AI agents</Badge>}
                {analysis.health && <Badge tone="bad">PHI / HIPAA</Badge>}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {analysis.entities.map((e) => (
                  <span key={e} className="inline-flex items-center gap-1 rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-2xs text-zinc-300">
                    <Table2 className="h-3 w-3 text-zinc-500" />
                    {e}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-zinc-500">
                {settings.apiKey ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-lime-300" /> BYOK on: {settings.provider} adds entity hints, validated before merge
                  </span>
                ) : (
                  "Deterministic synthesizer · no API key needed · ⌘/Ctrl + Enter"
                )}
              </p>
              <Button variant="primary" onClick={() => void onStitch()} disabled={stitching || prompt.trim().length < 3}>
                {stitching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
                Stitch Blueprint
              </Button>
            </div>
          </div>
        </Panel>

        {/* Live blueprint */}
        <Panel title="Live blueprint" icon={<StatusDot tone="bolt" pulse />} subtitle={`${blueprint.slug} · revision ${blueprint.revision}`}>
          <div className="space-y-4">
            <div>
              <p className="text-lg font-semibold text-zinc-50">{blueprint.name}</p>
              <p className="mt-0.5 text-sm text-zinc-400">{blueprint.tagline}</p>
            </div>
            <div className={cn("rounded-md border p-3 text-sm", verdictTone === "good" ? "border-emerald-500/30 bg-emerald-500/5" : verdictTone === "warn" ? "border-amber-500/30 bg-amber-500/5" : "border-rose-500/30 bg-rose-500/5")}>
              <p className={cn("font-medium", TONE_TEXT[verdictTone])}>{readiness.headline}</p>
            </div>
            <div className="space-y-2">
              {readiness.categories.map((c) => (
                <button key={c.key} type="button" onClick={() => onNavigate(c.key)} className="group flex w-full items-center gap-3 text-left">
                  <span className="w-28 shrink-0 text-xs text-zinc-400 group-hover:text-zinc-200">{c.label}</span>
                  <ProgressBar value={c.score} className="flex-1" />
                  <span className={cn("w-8 text-right font-mono text-xs tabular-nums", TONE_TEXT[scoreTone(c.score)])}>{c.score}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-600 group-hover:text-zinc-300" />
                </button>
              ))}
            </div>
            <dl className="grid grid-cols-4 gap-2 text-center">
              {[
                { label: "Tables", value: blueprint.tables.length },
                { label: "Routes", value: blueprint.api.resources.length },
                { label: "Findings", value: security.findings.length },
                { label: "Files", value: files.length },
              ].map((s) => (
                <div key={s.label} className="rounded-md border border-zinc-800 bg-zinc-950 py-2">
                  <dt className="text-2xs font-medium text-zinc-500">{s.label}</dt>
                  <dd className="font-mono text-base font-semibold text-zinc-100">{s.value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-1.5">
              {domainTables.map((t) => (
                <span key={t.name} className="inline-flex items-center gap-1 rounded border border-zinc-800 px-1.5 py-0.5 font-mono text-2xs text-zinc-300">
                  <StatusDot tone={t.rlsEnabled ? "good" : "bad"} />
                  {t.name}
                </span>
              ))}
            </div>
            {blueprint.importSummary && (
              <div className="rounded-md border border-ash-800 bg-ash-950 p-3 text-xs">
                <p className="font-medium text-ash-200">Imported from {blueprint.importSummary.source}</p>
                <p className="mt-1 text-ash-400">
                  {blueprint.importSummary.tables} tables · {blueprint.importSummary.columns} columns · {blueprint.importSummary.routes} routes · {blueprint.importSummary.envVars} env vars, from {blueprint.importSummary.sqlFiles} SQL files. Open any organ to work on the real app.
                </p>
                {blueprint.importSummary.skipped.length > 0 && <p className="mt-1 text-ash-500">Not imported: {blueprint.importSummary.skipped.join(" ")}</p>}
              </div>
            )}
            {pending.pending > 0 && (
              <p className="text-xs text-zinc-500">
                {pending.pending} pending migration{pending.pending > 1 ? "s" : ""}: <span className="text-rose-400">{pending.downtime} downtime</span> · <span className="text-amber-400">{pending.warning} warning</span> · <span className="text-emerald-400">{pending.safe} safe</span>
              </p>
            )}
          </div>
        </Panel>
      </div>

      {/* Presets */}
      <div>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">One-click presets</h3>
            <p className="text-xs text-zinc-500">Realistic apps with deliberate flaws. Load one, then watch the score rise as each organ fixes them.</p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {PRESETS.map((p) => {
            const isActive = blueprint.presetId === p.id;
            return (
              <div key={p.id} className={cn("flex flex-col rounded-lg border bg-zinc-900/60 p-4 transition-colors", isActive ? "border-lime-400/40" : "border-zinc-800 hover:border-zinc-700")}>
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-700 bg-zinc-950 text-lime-300">{PRESET_ICON[p.id]}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-50">{p.name}</p>
                    <p className="text-2xs text-zinc-500">{p.category}</p>
                  </div>
                  {isActive && <Badge tone="bolt" className="ml-auto">active</Badge>}
                </div>
                <p className="mt-3 text-xs text-zinc-400">{p.tagline}</p>
                <ul className="mt-3 flex-1 space-y-1.5">
                  {p.storyline.map((s) => (
                    <li key={s} className="flex gap-2 text-xs text-zinc-400">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-zinc-600" />
                      {s}
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-4 w-full"
                  variant={isActive ? "secondary" : "primary"}
                  onClick={() => loadPreset(p.id)}
                >
                  {isActive ? "Reload preset" : `Load ${p.name}`}
                </Button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
