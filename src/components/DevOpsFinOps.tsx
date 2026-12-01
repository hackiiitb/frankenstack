"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  DollarSign,
  Download,
  FileCode2,
  Gauge,
  Loader2,
  Package,
  Rocket,
  Server,
  TrendingDown,
  XCircle,
} from "lucide-react";
import type { AwsRegion, ComputeKind, DbInstanceClass, DevOpsConfig, FileOrgan, InstanceSize } from "@/types/blueprint";
import { useBlueprint } from "@/context/BlueprintContext";
import { REGION_LABELS, SIZE_SPECS, estimateCosts, type CostCategory } from "@/lib/engines/finops";
import { downloadProjectZip, zipFileName } from "@/lib/zipExporter";
import { formatNumber, formatUsd } from "@/lib/utils";
import { Badge, Button, CodeBlock, OrganHeader, Panel, ProgressBar, ScoreRing, Segmented, TONE_STROKE, TONE_TEXT, Toggle, cn, inputClass, scoreTone, type Tone } from "@/components/ui";
import type { OrganKey } from "@/components/Shell";

/* ------------------------------------------------------------------ */
/* Readiness brief                                                     */
/* ------------------------------------------------------------------ */

const VERDICT: Record<string, { label: string; tone: Tone; blurb: string }> = {
  go: { label: "GO", tone: "good", blurb: "Deployment confidence is high." },
  conditional: { label: "CONDITIONAL GO", tone: "warn", blurb: "Shippable to a limited audience. Close the risks first." },
  "no-go": { label: "NO-GO", tone: "bad", blurb: "Do not ship. Blockers would expose data or cause downtime." },
};

const CATEGORY_ORGAN: Record<string, OrganKey> = { design: "design", api: "api", database: "database", security: "security", devops: "devops" };

function ReadinessBrief({ onNavigate }: { onNavigate: (k: OrganKey) => void }) {
  const { readiness } = useBlueprint();
  const v = VERDICT[readiness.verdict] ?? { label: "NO-GO", tone: "bad" as Tone, blurb: "" };
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <Panel title="Production Readiness & Deployment Confidence" icon={<Gauge className="h-4 w-4" />}>
        <div className="flex flex-wrap items-center gap-6">
          <ScoreRing score={readiness.overall} size={128} strokeWidth={9} label="readiness" />
          <div className="min-w-0 flex-1">
            <p className={cn("font-mono text-xs uppercase tracking-[0.2em]", TONE_TEXT[v.tone])}>{v.label}</p>
            <p className="mt-1 text-lg font-semibold text-zinc-50">{readiness.overall}/100</p>
            <p className="mt-1 text-sm text-zinc-400">{v.blurb}</p>
          </div>
        </div>
        <div className="mt-5 space-y-2">
          {readiness.categories.map((c) => {
            const contribution = Math.round(c.score * c.weight * 10) / 10;
            return (
              <div key={c.key} className="rounded-md border border-zinc-800 bg-zinc-950">
                <button type="button" onClick={() => setOpen(open === c.key ? null : c.key)} className="flex w-full items-center gap-3 px-3 py-2 text-left" aria-expanded={open === c.key}>
                  <span className="w-28 shrink-0 text-xs text-zinc-300">{c.label}</span>
                  <span className="w-9 shrink-0 font-mono text-[10px] text-zinc-500">{Math.round(c.weight * 100)}%</span>
                  <ProgressBar value={c.score} className="flex-1" />
                  <span className={cn("w-8 text-right font-mono text-xs tabular-nums", TONE_TEXT[scoreTone(c.score)])}>{c.score}</span>
                  <span className="w-12 text-right font-mono text-[10px] text-zinc-500">+{contribution}</span>
                </button>
                {open === c.key && (
                  <div className="border-t border-zinc-800 px-3 py-2">
                    <ul className="space-y-1">
                      {c.checks.map((ch) => (
                        <li key={ch.id} className="flex items-center gap-2 text-[11px]">
                          {ch.value >= 1 ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <XCircle className={cn("h-3.5 w-3.5", ch.value > 0 ? "text-amber-400" : "text-rose-400")} />}
                          <span className="flex-1 text-zinc-300">{ch.label}</span>
                          <span className="font-mono text-zinc-500">{ch.detail}</span>
                        </li>
                      ))}
                    </ul>
                    {c.key !== "devops" && (
                      <Button size="sm" variant="ghost" className="mt-2" onClick={() => onNavigate(CATEGORY_ORGAN[c.key] ?? "workbench")}>
                        Open {c.label} organ →
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel title="Go / No-Go risk brief" icon={<Rocket className="h-4 w-4" />} subtitle="Plain-English summary for a launch review">
        <div className={cn("rounded-md border p-3 text-sm font-medium", v.tone === "good" ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-200" : v.tone === "warn" ? "border-amber-500/30 bg-amber-500/5 text-amber-200" : "border-rose-500/30 bg-rose-500/5 text-rose-200")}>{readiness.headline}</div>
        <div className="mt-4 space-y-4 text-xs">
          <section>
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-rose-300">Blockers ({readiness.blockers.length})</p>
            {readiness.blockers.length ? (
              <ul className="space-y-1">
                {readiness.blockers.map((b) => (
                  <li key={b} className="flex gap-2 text-zinc-300">
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                    {b}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-zinc-500">None. No critical findings or downtime migrations.</p>
            )}
          </section>
          <section>
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-amber-300">Risks ({readiness.risks.length})</p>
            {readiness.risks.length ? (
              <ul className="space-y-1">
                {readiness.risks.map((r) => (
                  <li key={r} className="flex gap-2 text-zinc-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                    {r}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-zinc-500">No open risks.</p>
            )}
          </section>
          <section>
            <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-emerald-300">Strengths ({readiness.strengths.length})</p>
            {readiness.strengths.length ? (
              <ul className="space-y-1">
                {readiness.strengths.map((s) => (
                  <li key={s} className="flex gap-2 text-zinc-300">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    {s}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-zinc-500">No category has reached 90 yet.</p>
            )}
          </section>
        </div>
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pipeline & infrastructure                                           */
/* ------------------------------------------------------------------ */

function useDevops() {
  const { blueprint, mutate } = useBlueprint();
  const set = (patch: Partial<DevOpsConfig>, action: string, detail?: string) =>
    mutate((bp) => ({ ...bp, devops: { ...bp.devops, ...patch } }), { category: "devops", action, detail: detail ?? action });
  return { d: blueprint.devops, stack: blueprint.stack, set };
}

function PipelinePanel() {
  const { d, stack, set } = useDevops();
  const flag = (on: boolean, what: string) => `${on ? "Enabled" : "Disabled"} ${what}`;
  return (
    <Panel title="Build & CI pipeline" icon={<Package className="h-4 w-4" />} subtitle="Regenerates Dockerfile and .github/workflows/ci.yml">
      <div className="space-y-3">
        {stack.docker ? (
          <>
            <Toggle checked={d.dockerMultiStage} onChange={(v) => set({ dockerMultiStage: v }, flag(v, "multi-stage Docker build"))} label="Multi-stage Dockerfile" description="deps → build → slim standalone runtime" />
            <Toggle checked={d.dockerNonRoot} onChange={(v) => set({ dockerNonRoot: v }, flag(v, "non-root container user"))} label="Non-root runtime user" description="USER nextjs (uid 1001)" />
          </>
        ) : (
          <p className="rounded-md border border-dashed border-zinc-800 p-2.5 text-xs text-zinc-500">Docker is off in the stack, so the app ships as a platform build with no container image.</p>
        )}
        <Toggle checked={d.healthcheck} onChange={(v) => set({ healthcheck: v }, flag(v, "health check"))} label="Health check" description="/api/health for HEALTHCHECK and the load balancer" />
        <div className="border-t border-zinc-800 pt-3">
          <p className="mb-2 text-xs font-medium text-zinc-400">GitHub Actions jobs</p>
          <div className="space-y-3">
            <Toggle checked={d.ci.lint} onChange={(v) => set({ ci: { ...d.ci, lint: v } }, flag(v, "CI lint"))} label="Lint" description="npm run lint" />
            <Toggle checked={d.ci.typecheck} onChange={(v) => set({ ci: { ...d.ci, typecheck: v } }, flag(v, "CI typecheck"))} label="Typecheck" description="tsc --noEmit" />
            <Toggle checked={d.ci.test} onChange={(v) => set({ ci: { ...d.ci, test: v } }, flag(v, "CI tests"))} label="Tests" description="vitest run (validation tests included)" />
            <Toggle checked={d.ci.securityScan} onChange={(v) => set({ ci: { ...d.ci, securityScan: v } }, flag(v, "CI security scan"))} label="Security check" description="npm audit + gitleaks secret scan" />
          </div>
        </div>
      </div>
    </Panel>
  );
}

function InfraPanel() {
  const { d, stack, set } = useDevops();
  if (!stack.aws) {
    return (
      <Panel title="Infrastructure" icon={<Cloud className="h-4 w-4" />} subtitle="Vercel + managed PostgreSQL">
        <div className="space-y-3">
          <p className="text-xs text-zinc-500">AWS is off in the stack, so the target is Vercel and the export contains vercel.json instead of Terraform. Turn AWS on in the Idea Workbench to generate main.tf.</p>
          <label className="block space-y-1">
            <span className="text-[11px] text-zinc-500">Database size</span>
            <select value={d.dbInstance} onChange={(e) => set({ dbInstance: e.target.value as DbInstanceClass }, "Changed database size", e.target.value)} className={inputClass}>
              {(["db.t4g.micro", "db.t4g.small", "db.t4g.medium", "db.r6g.large"] as DbInstanceClass[]).map((c) => (
                <option key={c} value={c}>
                  {c}-equivalent
                </option>
              ))}
            </select>
          </label>
          <Toggle checked={d.multiAz} onChange={(v) => set({ multiAz: v }, `${v ? "Enabled" : "Disabled"} HA replica`)} label="High-availability replica" />
          <Toggle checked={d.backupsEnabled} onChange={(v) => set({ backupsEnabled: v }, `${v ? "Enabled" : "Disabled"} backups`)} label="Point-in-time backups" />
        </div>
      </Panel>
    );
  }
  return (
    <Panel title="AWS infrastructure" icon={<Server className="h-4 w-4" />} subtitle="Regenerates terraform/main.tf">
      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-[11px] text-zinc-500">Region</span>
          <select value={d.region} onChange={(e) => set({ region: e.target.value as AwsRegion }, "Changed AWS region", e.target.value)} className={inputClass}>
            {(Object.keys(REGION_LABELS) as AwsRegion[]).map((r) => (
              <option key={r} value={r}>
                {r} · {REGION_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-zinc-400">Compute</span>
          <Segmented<ComputeKind> size="sm" value={d.compute} onChange={(v) => set({ compute: v }, "Changed compute", v)} options={[{ value: "fargate", label: "ECS Fargate" }, { value: "ec2", label: "EC2" }]} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-zinc-400">App size</span>
          <Segmented<InstanceSize>
            size="sm"
            value={d.instanceSize}
            onChange={(v) => set({ instanceSize: v }, "Changed app size", v)}
            options={(Object.keys(SIZE_SPECS) as InstanceSize[]).map((s) => ({ value: s, label: d.compute === "fargate" ? `${SIZE_SPECS[s].vcpu} vCPU` : SIZE_SPECS[s].ec2Type }))}
          />
        </div>
        <label className="block space-y-1">
          <span className="text-[11px] text-zinc-500">RDS instance</span>
          <select value={d.dbInstance} onChange={(e) => set({ dbInstance: e.target.value as DbInstanceClass }, "Changed RDS instance", e.target.value)} className={cn(inputClass, "font-mono")}>
            {(["db.t4g.micro", "db.t4g.small", "db.t4g.medium", "db.r6g.large"] as DbInstanceClass[]).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <Toggle checked={d.multiAz} onChange={(v) => set({ multiAz: v }, `${v ? "Enabled" : "Disabled"} Multi-AZ`)} label="Multi-AZ" description="Standby RDS + 2 app tasks minimum" />
        <Toggle checked={d.backupsEnabled} onChange={(v) => set({ backupsEnabled: v }, `${v ? "Enabled" : "Disabled"} automated backups`)} label="Automated backups" />
        {d.backupsEnabled && (
          <div className="flex items-center justify-between gap-2 pl-1 text-xs text-zinc-400">
            <span>Retention</span>
            <Segmented<string>
              size="sm"
              value={String(d.backupRetentionDays)}
              onChange={(v) => set({ backupRetentionDays: Number(v) }, "Changed backup retention", `${v} days`)}
              options={["1", "7", "14", "35"].map((x) => ({ value: x, label: `${x}d` }))}
            />
          </div>
        )}
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* FinOps                                                              */
/* ------------------------------------------------------------------ */

const CATEGORY_COLOR: Record<CostCategory, string> = {
  compute: "#a3e635",
  database: "#38bdf8",
  network: "#a78bfa",
  storage: "#fbbf24",
  observability: "#f472b6",
  platform: "#2dd4bf",
};

/** Slider position 0..100 ↔ 0.1M..500M requests/month on a log scale. */
const toTraffic = (pos: number) => Math.round(10 ** (-1 + (pos / 100) * Math.log10(5000)) * 10) / 10;
const toPos = (m: number) => Math.round(((Math.log10(Math.max(0.1, m)) + 1) / Math.log10(5000)) * 100);

function FinOpsPanel() {
  const { blueprint } = useBlueprint();
  const { d, set } = useDevops();
  const [traffic, setTraffic] = useState(d.monthlyRequestsMillions);
  const [budget, setBudget] = useState(String(d.monthlyBudgetUsd));
  const [hours, setHours] = useState(d.stagingActiveHoursPerWeek);
  const [synced, setSynced] = useState({ t: d.monthlyRequestsMillions, b: d.monthlyBudgetUsd, h: d.stagingActiveHoursPerWeek });
  if (synced.t !== d.monthlyRequestsMillions || synced.b !== d.monthlyBudgetUsd || synced.h !== d.stagingActiveHoursPerWeek) {
    setSynced({ t: d.monthlyRequestsMillions, b: d.monthlyBudgetUsd, h: d.stagingActiveHoursPerWeek });
    setTraffic(d.monthlyRequestsMillions);
    setBudget(String(d.monthlyBudgetUsd));
    setHours(d.stagingActiveHoursPerWeek);
  }

  // Live preview while dragging; the blueprint is only mutated on release.
  const preview = useMemo(
    () => estimateCosts({ ...blueprint, devops: { ...blueprint.devops, stagingActiveHoursPerWeek: hours } }, { monthlyRequestsMillions: traffic }),
    [blueprint, traffic, hours],
  );
  const max = Math.max(...preview.lineItems.map((i) => i.monthlyUsd), 1);
  const utilization = Math.min(1.5, preview.budgetUtilization);
  const budgetTone: Tone = preview.budgetUtilization > 1 ? "bad" : preview.budgetUtilization > 0.8 ? "warn" : "good";

  const commitTraffic = () => {
    if (traffic !== d.monthlyRequestsMillions) set({ monthlyRequestsMillions: traffic }, "Changed traffic forecast", `${d.monthlyRequestsMillions}M → ${traffic}M requests/month`);
  };
  const commitHours = () => {
    if (hours !== d.stagingActiveHoursPerWeek) set({ stagingActiveHoursPerWeek: hours }, "Changed staging schedule", `${hours} active hours/week`);
  };
  const commitBudget = () => {
    const n = Math.round(Number(budget));
    if (!Number.isFinite(n) || n < 10 || n > 1_000_000) {
      setBudget(String(d.monthlyBudgetUsd));
      return;
    }
    if (n !== d.monthlyBudgetUsd) set({ monthlyBudgetUsd: n }, "Changed monthly budget", `$${d.monthlyBudgetUsd} → $${n}`);
  };

  return (
    <Panel title="FinOps cost estimator & idle-resource guard" icon={<DollarSign className="h-4 w-4" />} subtitle={`${preview.target === "aws" ? `AWS ${d.region}` : "Vercel + managed Postgres"} · list prices, planning estimate`}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300">Production traffic</span>
              <span className="font-mono text-zinc-100">{traffic}M req/mo</span>
            </div>
            <input type="range" min={0} max={100} value={toPos(traffic)} onChange={(e) => setTraffic(toTraffic(Number(e.target.value)))} onPointerUp={commitTraffic} onKeyUp={commitTraffic} onBlur={commitTraffic} className="mt-1 w-full" aria-label="Monthly requests" />
            <p className="mt-1 font-mono text-[10px] text-zinc-500">
              avg {preview.avgRps} rps · peak {preview.peakRps} rps{preview.target === "aws" ? ` · ${preview.computeUnits} app task${preview.computeUnits === 1 ? "" : "s"}` : ""} · {preview.storageGb} GB storage · {formatNumber(preview.egressGb)} GB egress
            </p>
          </div>
          <label className="block">
            <span className="text-xs text-zinc-300">Monthly budget (USD)</span>
            <input value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^0-9]/g, ""))} onBlur={commitBudget} onKeyDown={(e) => e.key === "Enter" && commitBudget()} inputMode="numeric" className={cn(inputClass, "mt-1 font-mono")} />
          </label>
          <Toggle
            checked={d.budgetAlarm}
            onChange={(v) => set({ budgetAlarm: v }, `${v ? "Enabled" : "Disabled"} budget alarm`, v ? `AWS Budgets 80% forecast / 100% actual + CloudWatch EstimatedCharges at $${d.monthlyBudgetUsd}` : "Budget alarm removed")}
            label="Budget alarm"
            description="AWS Budgets + CloudWatch billing alarm → SNS email"
          />
          <Toggle checked={d.stagingEnvironment} onChange={(v) => set({ stagingEnvironment: v }, `${v ? "Added" : "Removed"} staging environment`)} label="Staging environment" description="Small always-on copy for QA" />
          {d.stagingEnvironment && (
            <>
              <Toggle
                checked={d.idleAutoStop}
                onChange={(v) => set({ idleAutoStop: v }, `${v ? "Enabled" : "Disabled"} idle-resource guard`, v ? `EventBridge Scheduler stops staging RDS + app outside ${d.stagingActiveHoursPerWeek} h/week` : "Staging runs 24/7")}
                label="Idle-resource guard"
                description={preview.target === "aws" ? "Scheduler stops staging RDS and compute off-hours; idle EC2 CPU alarm auto-stops" : "Pause the staging DB branch off-hours"}
              />
              <div className={cn(!d.idleAutoStop && "opacity-50")}>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Staging active hours / week</span>
                  <span className="font-mono text-zinc-200">{hours} h</span>
                </div>
                <input type="range" min={10} max={168} step={5} value={hours} onChange={(e) => setHours(Number(e.target.value))} onPointerUp={commitHours} onKeyUp={commitHours} onBlur={commitHours} className="mt-1 w-full" aria-label="Staging active hours per week" />
              </div>
            </>
          )}
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">Monthly total</p>
              <p className="mt-1 font-mono text-xl font-semibold text-zinc-50">{formatUsd(preview.totalMonthly)}</p>
              <p className="font-mono text-[10px] text-zinc-500">{formatUsd(preview.totalMonthly * 12)}/yr</p>
            </div>
            <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">Idle waste</p>
              <p className={cn("mt-1 font-mono text-xl font-semibold", d.idleAutoStop ? "text-zinc-500 line-through" : preview.idleWasteMonthly > 0 ? "text-amber-400" : "text-zinc-500")}>{formatUsd(preview.idleWasteMonthly)}</p>
              <p className="font-mono text-[10px] text-zinc-500">staging off-hours</p>
            </div>
            <div className="rounded-md border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">Guard saves</p>
              <p className={cn("mt-1 flex items-center gap-1 font-mono text-xl font-semibold", preview.idleSavingsMonthly > 0 ? "text-emerald-400" : "text-zinc-500")}>
                <TrendingDown className="h-4 w-4" />
                {formatUsd(preview.idleSavingsMonthly)}
              </p>
              <p className="font-mono text-[10px] text-zinc-500">{formatUsd(preview.idleSavingsMonthly * 12)}/yr</p>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Budget utilization</span>
              <span className={cn("font-mono", TONE_TEXT[budgetTone])}>
                {Math.round(preview.budgetUtilization * 100)}% of {formatUsd(preview.budgetUsd)}
              </span>
            </div>
            <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
              <div className="h-full rounded-full transition-all duration-500" style={{ width: `${(utilization / 1.5) * 100}%`, background: TONE_STROKE[budgetTone] }} />
              <div className="absolute inset-y-0 w-px bg-zinc-300" style={{ left: `${(1 / 1.5) * 100}%` }} title="Budget" />
              <div className="absolute inset-y-0 w-px bg-zinc-500" style={{ left: `${(0.8 / 1.5) * 100}%` }} title="80% alert" />
            </div>
          </div>

          <ul className="space-y-1.5">
            {preview.lineItems.map((item) => (
              <li key={item.id} className="text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 text-zinc-300">
                    <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: CATEGORY_COLOR[item.category] }} />
                    <span className="truncate">{item.label}</span>
                    {item.environment === "staging" && <Badge tone="warn">staging</Badge>}
                  </span>
                  <span className="shrink-0 font-mono text-zinc-200">{formatUsd(item.monthlyUsd, 2)}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-900">
                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${(item.monthlyUsd / max) * 100}%`, background: CATEGORY_COLOR[item.category] }} />
                  </div>
                  <span className="w-48 truncate text-right font-mono text-[10px] text-zinc-600" title={item.detail}>
                    {item.detail}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          {preview.recommendations.length > 0 && (
            <div className="rounded-md border border-amber-500/20 bg-amber-500/5 p-3">
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-amber-300">Recommendations</p>
              <ul className="space-y-1">
                {preview.recommendations.map((r) => (
                  <li key={r} className="text-[11px] text-zinc-300">
                    • {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Configs + export                                                    */
/* ------------------------------------------------------------------ */

const CONFIG_PATHS = ["Dockerfile", ".github/workflows/ci.yml", "terraform/main.tf", "vercel.json", "README.md", ".kiro/specs/architecture.md"];

const ORGAN_LABEL: Record<FileOrgan, string> = { design: "Design", api: "API", database: "Database", security: "Security", devops: "DevOps", docs: "Docs & scaffold" };

function ConfigsPanel() {
  const { files } = useBlueprint();
  const available = CONFIG_PATHS.map((p) => files.find((f) => f.path === p)).filter((f): f is NonNullable<typeof f> => Boolean(f));
  const [path, setPath] = useState(available[0]?.path ?? "");
  const file = available.find((f) => f.path === path) ?? available[0];
  return (
    <Panel title="Generated production configs" icon={<FileCode2 className="h-4 w-4" />}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {available.map((f) => (
          <button key={f.path} type="button" onClick={() => setPath(f.path)} className={cn("rounded border px-2 py-1 font-mono text-[11px]", file?.path === f.path ? "border-lime-400/40 bg-lime-400/10 text-lime-200" : "border-zinc-800 text-zinc-400 hover:text-zinc-200")}>
            {f.path}
          </button>
        ))}
      </div>
      {file && <CodeBlock code={file.content} path={file.path} language={file.language} maxHeight={520} />}
    </Panel>
  );
}

function ExportPanel() {
  const { blueprint, files, readiness, notify } = useBlueprint();
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ name: string; bytes: number; count: number } | null>(null);
  const groups = useMemo(() => {
    const map = new Map<FileOrgan, string[]>();
    for (const f of files) map.set(f.organ, [...(map.get(f.organ) ?? []), f.path]);
    return Array.from(map.entries());
  }, [files]);
  const totalChars = files.reduce((s, f) => s + f.content.length, 0);

  const download = async () => {
    setBusy(true);
    try {
      const r = await downloadProjectZip(blueprint);
      setLast({ name: r.fileName, bytes: r.bytes, count: r.files.length });
      notify(`Downloaded ${r.fileName}: ${r.files.length} files, ${(r.bytes / 1024).toFixed(1)} KB.`, "good");
    } catch (error) {
      notify(`Export failed: ${error instanceof Error ? error.message : "unknown error"}`, "bad");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="One-click launchpad export" icon={<Download className="h-4 w-4" />} subtitle="A real .zip built in the browser with JSZip">
      <div className="space-y-4">
        <div className="rounded-md border border-lime-400/20 bg-lime-400/[0.04] p-4">
          <p className="font-mono text-sm text-lime-200">{zipFileName(blueprint)}</p>
          <p className="mt-1 text-xs text-zinc-400">
            {files.length} files · {(totalChars / 1024).toFixed(0)} KB of source · readiness {readiness.overall}/100 recorded in README.md
          </p>
          <Button className="mt-3 w-full" variant="primary" onClick={() => void download()} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download production starter
          </Button>
          {last && (
            <p className="mt-2 text-center font-mono text-[10px] text-zinc-500">
              last export: {last.count} files, {(last.bytes / 1024).toFixed(1)} KB compressed
            </p>
          )}
        </div>
        <div className="code-scroll max-h-[360px] space-y-3 overflow-y-auto">
          {groups.map(([organ, paths]) => (
            <div key={organ}>
              <p className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                <span>{ORGAN_LABEL[organ]}</span>
                <span>{paths.length}</span>
              </p>
              <ul>
                {paths.map((p) => (
                  <li key={p} className="truncate font-mono text-[11px] text-zinc-400" title={p}>
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Organ                                                               */
/* ------------------------------------------------------------------ */

export function DevOpsFinOps({ onNavigate }: { onNavigate: (key: OrganKey) => void }) {
  const { readiness, cost } = useBlueprint();
  const category = readiness.categories.find((c) => c.key === "devops");
  return (
    <div className="space-y-6">
      <OrganHeader
        kicker="Organ 5 · DevOps / FinOps · 15%"
        title="DevOps, FinOps & Launchpad"
        description="The weighted readiness score and Go/No-Go brief, generated Docker, CI and Terraform configs with a FinOps idle-resource guard, and a one-click .zip of everything."
        score={category?.score}
        actions={<Badge tone={cost.overBudget ? "bad" : "good"}>{formatUsd(cost.totalMonthly)}/mo est.</Badge>}
      />
      <ReadinessBrief onNavigate={onNavigate} />
      <FinOpsPanel />
      <div className="grid gap-6 xl:grid-cols-3">
        <PipelinePanel />
        <InfraPanel />
        <ExportPanel />
      </div>
      <ConfigsPanel />
    </div>
  );
}
