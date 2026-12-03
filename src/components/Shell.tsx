"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Database,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  Palette,
  RotateCcw,
  ScanSearch,
  Route,
  Server,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import type { ReadinessCategoryKey } from "@/types/blueprint";
import { useBlueprint, type LlmProvider } from "@/context/BlueprintContext";
import { downloadProjectZip } from "@/lib/zipExporter";
import { Badge, Button, Modal, Score, Segmented, StatusDot, TONE_STROKE, TONE_TEXT, Toggle, cn, inputClass, scoreTone, type Tone } from "@/components/ui";

export type OrganKey = "workbench" | ReadinessCategoryKey | "analyze";

interface NavItem {
  key: OrganKey;
  label: string;
  organ: string;
  icon: ReactNode;
}

export const NAV: NavItem[] = [
  { key: "workbench", label: "Idea Workbench", organ: "Intake", icon: <FlaskConical className="h-4 w-4" /> },
  { key: "design", label: "Design Studio", organ: "Organ 1", icon: <Palette className="h-4 w-4" /> },
  { key: "api", label: "API Architect", organ: "Organ 2", icon: <Route className="h-4 w-4" /> },
  { key: "database", label: "DB Time-Traveler", organ: "Organ 3", icon: <Database className="h-4 w-4" /> },
  { key: "security", label: "Security Immune", organ: "Organ 4", icon: <ShieldCheck className="h-4 w-4" /> },
  { key: "devops", label: "DevOps & FinOps", organ: "Organ 5", icon: <Server className="h-4 w-4" /> },
  { key: "analyze", label: "Analyze existing app", organ: "Connect", icon: <ScanSearch className="h-4 w-4" /> },
];

const VERDICT: Record<string, { label: string; tone: Tone }> = {
  go: { label: "GO", tone: "good" },
  conditional: { label: "CONDITIONAL", tone: "warn" },
  "no-go": { label: "NO-GO", tone: "bad" },
};

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-copper-400 text-ash-950">
        <Zap className="h-4 w-4" strokeWidth={2.25} />
      </span>
      <span className="text-[0.9375rem] font-semibold tracking-tight text-ash-50">FrankenStack</span>
    </div>
  );
}

/**
 * The one authored moment (DESIGN.md): when the blueprint first reaches GO, a current runs along the
 * header seam and the creature is pronounced alive. It plays once per crossing and rests.
 */
function useAliveMoment(verdict: string, revision: number) {
  const prev = useRef<string | null>(null);
  const [aliveAt, setAliveAt] = useState<number | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = verdict;
    if (before && before !== "go" && verdict === "go") setAliveAt(revision);
  }, [verdict, revision]);
  // Its own timer, so later changes to the blueprint cannot cancel the dismissal.
  useEffect(() => {
    if (aliveAt === null) return;
    const t = setTimeout(() => setAliveAt(null), 3200);
    return () => clearTimeout(t);
  }, [aliveAt]);
  return aliveAt;
}

function AliveBanner({ name }: { name: string }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-full z-30" role="status" aria-live="polite">
      <div className="alive-current h-[2px] w-full" aria-hidden />
      <div className="mx-auto mt-3 w-fit animate-rise rounded-md border border-emerald-400/40 bg-ash-900 px-4 py-2 text-sm text-ash-50 shadow-[0_12px_28px_-8px_rgb(0_0_0/0.6)]">
        <span className="font-semibold text-emerald-300">It&apos;s alive.</span> {name} cleared every blocker and is ready to ship.
      </div>
    </div>
  );
}

/** Tracks which organ scores moved on the last change, for the seam highlight. */
function useScoreSeams(categories: Array<{ key: string; score: number }>, revision: number) {
  const prev = useRef<Record<string, number> | null>(null);
  const [seams, setSeams] = useState<{ revision: number; deltas: Record<string, number> }>({ revision: 0, deltas: {} });
  useEffect(() => {
    const now = Object.fromEntries(categories.map((c) => [c.key, c.score]));
    const before = prev.current;
    prev.current = now;
    if (!before) return;
    const deltas: Record<string, number> = {};
    for (const [k, v] of Object.entries(now)) if (before[k] !== undefined && before[k] !== v) deltas[k] = v - (before[k] ?? v);
    if (Object.keys(deltas).length === 0) return;
    setSeams({ revision, deltas });
    const t = setTimeout(() => setSeams((s) => (s.revision === revision ? { revision, deltas: {} } : s)), 1600);
    return () => clearTimeout(t);
  }, [categories, revision]);
  return seams.deltas;
}

function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, updateSettings } = useBlueprint();
  const [draftKey, setDraftKey] = useState(settings.apiKey);
  const [provider, setProvider] = useState<LlmProvider>(settings.provider);
  const [model, setModel] = useState(settings.model);
  const [remember, setRemember] = useState(settings.rememberKey);
  const [show, setShow] = useState(false);

  const save = () => {
    updateSettings({ apiKey: draftKey.trim(), provider, model: model.trim(), rememberKey: remember });
    onClose();
  };
  const clear = () => {
    setDraftKey("");
    updateSettings({ apiKey: "", rememberKey: false });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-copper-300" /> Bring your own API key
        </span>
      }
      footer={
        <>
          {settings.apiKey && (
            <Button variant="danger" onClick={clear}>
              Remove key
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-zinc-400">
          Optional. Every engine in FrankenStack runs deterministically without a key. With a key, <span className="text-zinc-200">Stitch Blueprint</span> asks the LLM for extra domain entities, then validates and merges them. If the call fails, it falls back to the deterministic synthesizer.
        </p>
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Provider</span>
          <div>
            <Segmented<LlmProvider>
              value={provider}
              onChange={setProvider}
              options={[
                { value: "openai", label: "OpenAI" },
                { value: "anthropic", label: "Anthropic" },
              ]}
            />
          </div>
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">API key</span>
          <div className="relative">
            <input
              type={show ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder={provider === "openai" ? "sk-..." : "sk-ant-..."}
              className={cn(inputClass, "pr-10 font-mono")}
            />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300" aria-label={show ? "Hide key" : "Show key"}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Model (optional)</span>
          <input value={model} onChange={(e) => setModel(e.target.value)} placeholder={provider === "openai" ? "gpt-4o-mini" : "claude-3-5-haiku-latest"} className={cn(inputClass, "font-mono")} />
        </label>
        <Toggle checked={remember} onChange={setRemember} label="Remember on this device" description="Off: the key lives in sessionStorage and is cleared when the tab closes. On: stored in localStorage." tone="warn" />
        <p className="rounded-md border border-zinc-800 bg-zinc-950 p-2.5 text-xs text-zinc-500">
          The key is sent only in the <code className="font-mono text-zinc-300">x-byok-key</code> header of a single request to this app&apos;s <code className="font-mono text-zinc-300">/api/enhance</code> route, which forwards it to the provider. It is never stored or logged on the server.
        </p>
      </div>
    </Modal>
  );
}

function Toasts() {
  const { toasts, dismissToast } = useBlueprint();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto flex items-start gap-3 rounded-md border border-ash-700 bg-ash-850 px-3 py-2.5 text-sm shadow-[0_12px_28px_-8px_rgb(0_0_0/0.6)] animate-rise">
          <StatusDot tone={t.tone} className="mt-1.5" />
          <p className="flex-1 text-zinc-200">{t.message}</p>
          {t.delta !== undefined && t.delta !== 0 && (
            <span className={cn("text-xs font-semibold tabular-nums", t.delta > 0 ? "text-emerald-400" : "text-rose-400")}>
              {t.delta > 0 ? "+" : ""}
              {t.delta}
            </span>
          )}
          <button type="button" onClick={() => dismissToast(t.id)} className="text-zinc-500 hover:text-zinc-300" aria-label="Dismiss">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Shell({ active, onNavigate, children }: { active: OrganKey; onNavigate: (key: OrganKey) => void; children: ReactNode }) {
  const { blueprint, readiness, security, settings, resetSandbox, lastChange, hydrated, notify } = useBlueprint();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const verdict = VERDICT[readiness.verdict] ?? { label: "NO-GO", tone: "bad" as Tone };
  const seams = useScoreSeams(readiness.categories, blueprint.revision);
  const alive = useAliveMoment(readiness.verdict, blueprint.revision);
  const scoreFor = (key: OrganKey): number | null => (key === "workbench" ? null : readiness.categories.find((c) => c.key === key)?.score ?? null);

  const exportZip = async () => {
    setExporting(true);
    try {
      const result = await downloadProjectZip(blueprint);
      notify(`Downloaded ${result.fileName} (${result.files.length} files).`, "good");
    } catch (error) {
      notify(`Export failed: ${error instanceof Error ? error.message : "unknown error"}`, "bad");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="min-h-screen bg-ash-950 text-ash-100">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-copper-400 focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ash-950">
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b border-ash-800 bg-ash-950">
        {alive !== null && <AliveBanner key={alive} name={blueprint.name} />}
        <div className="flex h-14 items-center gap-4 px-4 lg:px-5">
          <Logo />
          <span className="hidden h-5 w-px bg-ash-800 md:block" aria-hidden />
          <div className="hidden min-w-0 flex-1 items-center gap-2.5 md:flex">
            <span className="truncate text-sm font-medium text-ash-50">{blueprint.name}</span>
            <Badge>{blueprint.domain}</Badge>
            <span className="text-xs tabular-nums text-ash-500">rev {blueprint.revision}</span>
            {!hydrated && <Loader2 className="h-3.5 w-3.5 animate-spin text-ash-500" />}
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <div className="mr-2 hidden items-center gap-3 sm:flex">
              <Score score={readiness.overall} size="sm" label="readiness" />
              <div className="leading-tight">
                <p className={cn("text-xs font-semibold", TONE_TEXT[verdict.tone])}>{verdict.label}</p>
                <p className="text-2xs text-ash-500">readiness</p>
              </div>
              {lastChange && lastChange.delta !== 0 && (
                <span key={lastChange.revision} className={cn("inline-flex animate-rise items-center gap-0.5 text-xs font-semibold tabular-nums", lastChange.delta > 0 ? "text-emerald-300" : "text-rose-400")}>
                  {lastChange.delta > 0 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                  {Math.abs(lastChange.delta)}
                </span>
              )}
            </div>
            <Button size="sm" variant="ghost" onClick={() => setSettingsOpen(true)} aria-label="BYOK settings">
              <KeyRound className="h-4 w-4" />
              <span className="hidden lg:inline">BYOK</span>
              {settings.apiKey && <StatusDot tone="good" />}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setResetOpen(true)} aria-label="Reset sandbox">
              <RotateCcw className="h-4 w-4" />
              <span className="hidden lg:inline">Reset Sandbox</span>
            </Button>
            <Button size="sm" variant="primary" onClick={exportZip} disabled={exporting}>
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              <span className="hidden sm:inline">Export .zip</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="flex">
        <nav className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-64 shrink-0 flex-col border-r border-ash-800 bg-ash-900 lg:flex" aria-label="Organs">
          <div className="flex-1 space-y-px overflow-y-auto p-2">
            {NAV.map((item) => {
              const score = scoreFor(item.key);
              const isActive = active === item.key;
              const delta = seams[item.key];
              return (
                <button key={item.key} type="button" onClick={() => onNavigate(item.key)} aria-current={isActive ? "page" : undefined}
                  className={cn("group relative flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors duration-150",
                    isActive ? "bg-ash-800 text-ash-50" : "text-ash-300 hover:bg-ash-800/60 hover:text-ash-50", delta !== undefined && "just-changed")}
                >
                  <span className={cn("shrink-0", isActive ? "text-copper-300" : "text-ash-500 group-hover:text-ash-300")}>{item.icon}</span>
                  <span className={cn("min-w-0 flex-1 truncate pb-0.5 text-sm font-medium", isActive && "suture")}>{item.label}</span>
                  {delta !== undefined && (
                    <span className={cn("animate-rise text-2xs font-semibold tabular-nums", delta > 0 ? "text-emerald-300" : "text-rose-400")}>
                      {delta > 0 ? "+" : ""}{delta}
                    </span>
                  )}
                  {item.key === "security" && security.counts.critical > 0 && <StatusDot tone="bad" />}
                  {score !== null && <span className={cn("w-7 text-right text-xs font-medium tabular-nums", TONE_TEXT[scoreTone(score)])}>{score}</span>}
                </button>
              );
            })}
          </div>
          <div className="border-t border-ash-800 px-4 py-4">
            <p className="text-xs font-medium text-ash-400">How readiness is weighted</p>
            <div className="mt-3 space-y-2">
              {readiness.categories.map((c) => (
                <div key={c.key} className="flex items-center gap-2.5 text-2xs">
                  <span className="w-14 truncate text-ash-400">{c.label.split(" ")[0]}</span>
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-ash-800">
                    <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${c.score}%`, background: TONE_STROKE[scoreTone(c.score)] }} />
                  </div>
                  <span className="w-7 text-right tabular-nums text-ash-500">{Math.round(c.weight * 100)}%</span>
                </div>
              ))}
            </div>
          </div>
        </nav>

        <main id="main" className="min-w-0 flex-1">
          <div className="sticky top-14 z-30 flex gap-1 overflow-x-auto border-b border-ash-800 bg-ash-950 px-2 py-2 lg:hidden">
            {NAV.map((item) => {
              const score = scoreFor(item.key);
              return (
                <button key={item.key} type="button" onClick={() => onNavigate(item.key)} aria-current={active === item.key ? "page" : undefined}
                  className={cn("flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs font-medium", active === item.key ? "bg-ash-800 text-ash-50" : "text-ash-400")}
                >
                  {item.icon}
                  {item.label.split(" ")[0]}
                  {score !== null && <span className={cn("tabular-nums", TONE_TEXT[scoreTone(score)])}>{score}</span>}
                </button>
              );
            })}
          </div>
          <div className="mx-auto max-w-[1360px] px-4 pb-32 pt-8 lg:px-10">{children}</div>
        </main>
      </div>

      <SettingsModal key={settingsOpen ? "open" : "closed"} open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Reset the sandbox?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetOpen(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => { resetSandbox(); setResetOpen(false); onNavigate("workbench"); }}>
              <RotateCcw className="h-4 w-4" /> Reset
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-ash-300">
          This clears the saved blueprint and audit log from this browser and reloads InvoiceFlow. Your BYOK settings stay.
        </p>
      </Modal>
      <Toasts />
    </div>
  );
}
