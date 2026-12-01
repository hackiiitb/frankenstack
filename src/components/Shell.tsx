"use client";

import { useState, type ReactNode } from "react";
import {
  Database,
  Download,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  Palette,
  RotateCcw,
  Route,
  Server,
  Settings,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import type { ReadinessCategoryKey } from "@/types/blueprint";
import { useBlueprint, type LlmProvider } from "@/context/BlueprintContext";
import { downloadProjectZip } from "@/lib/zipExporter";
import { Badge, Button, Modal, ScoreRing, Segmented, StatusDot, TONE_TEXT, Toggle, cn, inputClass, scoreTone, type Tone } from "@/components/ui";

export type OrganKey = "workbench" | ReadinessCategoryKey;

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
];

const VERDICT: Record<string, { label: string; tone: Tone }> = {
  go: { label: "GO", tone: "good" },
  conditional: { label: "CONDITIONAL", tone: "warn" },
  "no-go": { label: "NO-GO", tone: "bad" },
};

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-8 w-8 items-center justify-center rounded-md border border-lime-400/30 bg-lime-400/10 shadow-stitch">
        <Zap className="h-4 w-4 text-lime-300" />
        <span className="absolute -bottom-px left-1 right-1 h-px stitch-line" aria-hidden />
      </div>
      <div className="leading-tight">
        <p className="text-sm font-semibold tracking-tight text-zinc-50">FrankenStack</p>
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-zinc-500">SaaS Workbench</p>
      </div>
    </div>
  );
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
          <KeyRound className="h-4 w-4 text-lime-300" /> API Key (BYOK)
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
        <div key={t.id} className="pointer-events-auto flex items-start gap-3 rounded-md border border-zinc-800 bg-zinc-900/95 px-3 py-2.5 text-sm shadow-xl backdrop-blur animate-in">
          <StatusDot tone={t.tone} className="mt-1.5" />
          <p className="flex-1 text-zinc-200">{t.message}</p>
          {t.delta !== undefined && t.delta !== 0 && (
            <span className={cn("font-mono text-xs font-semibold", t.delta > 0 ? "text-emerald-400" : "text-rose-400")}>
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
    <div className="min-h-screen bg-lab-950 text-zinc-200">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-zinc-800 bg-lab-950/90 backdrop-blur">
        <div className="flex h-14 items-center gap-4 px-4">
          <Logo />
          <div className="mx-2 hidden h-6 w-px bg-zinc-800 md:block" />
          <div className="hidden min-w-0 flex-1 items-center gap-2 md:flex">
            <span className="truncate text-sm font-medium text-zinc-100">{blueprint.name}</span>
            <Badge>{blueprint.domain}</Badge>
            <span className="font-mono text-[11px] text-zinc-500">rev {blueprint.revision}</span>
            {!hydrated && <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-500" />}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="hidden items-center gap-3 rounded-md border border-zinc-800 bg-zinc-900/60 px-2.5 py-1 sm:flex">
              <ScoreRing score={readiness.overall} size={34} strokeWidth={3.5} label="readiness" />
              <div className="leading-tight">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">Readiness</p>
                <p className={cn("text-xs font-semibold", TONE_TEXT[verdict.tone])}>{verdict.label}</p>
              </div>
              {lastChange && lastChange.delta !== 0 && (
                <span key={lastChange.revision} className={cn("font-mono text-xs font-semibold animate-in", lastChange.delta > 0 ? "text-emerald-400" : "text-rose-400")}>
                  {lastChange.delta > 0 ? "▲" : "▼"} {Math.abs(lastChange.delta)}
                </span>
              )}
            </div>
            <Button size="sm" variant="ghost" onClick={() => setSettingsOpen(true)} aria-label="BYOK settings">
              <Settings className="h-4 w-4" />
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
        <div className="h-px stitch-line animate-pulse-line" aria-hidden />
      </header>

      <div className="flex">
        {/* Sidebar */}
        <nav className="sticky top-[57px] hidden h-[calc(100vh-57px)] w-60 shrink-0 flex-col border-r border-zinc-800 bg-lab-900/50 lg:flex" aria-label="Organs">
          <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
            {NAV.map((item) => {
              const score = scoreFor(item.key);
              const isActive = active === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onNavigate(item.key)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors",
                    isActive ? "bg-zinc-800/80 text-zinc-50" : "text-zinc-400 hover:bg-zinc-800/40 hover:text-zinc-200",
                  )}
                >
                  <span className={cn(isActive ? "text-lime-300" : "text-zinc-500 group-hover:text-zinc-300")}>{item.icon}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.label}</span>
                    <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-600">{item.organ}</span>
                  </span>
                  {score !== null && <span className={cn("font-mono text-xs tabular-nums", TONE_TEXT[scoreTone(score)])}>{score}</span>}
                  {item.key === "security" && security.counts.critical > 0 && <StatusDot tone="bad" pulse />}
                </button>
              );
            })}
          </div>
          <div className="border-t border-zinc-800 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-600">Weighted readiness</p>
            <div className="mt-2 space-y-1.5">
              {readiness.categories.map((c) => (
                <div key={c.key} className="flex items-center gap-2 text-[11px]">
                  <span className="w-20 truncate text-zinc-500">{c.label.split(" ")[0]}</span>
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-800">
                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${c.score}%`, background: scoreTone(c.score) === "good" ? "#34d399" : scoreTone(c.score) === "warn" ? "#fbbf24" : "#f43f5e" }} />
                  </div>
                  <span className="w-8 text-right font-mono text-zinc-500">{Math.round(c.weight * 100)}%</span>
                </div>
              ))}
            </div>
          </div>
        </nav>

        {/* Main */}
        <main className="min-w-0 flex-1">
          {/* Mobile organ tabs */}
          <div className="sticky top-[57px] z-30 flex gap-1 overflow-x-auto border-b border-zinc-800 bg-lab-950/95 px-2 py-2 backdrop-blur lg:hidden">
            {NAV.map((item) => {
              const score = scoreFor(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onNavigate(item.key)}
                  className={cn("flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium", active === item.key ? "bg-zinc-800 text-zinc-50" : "text-zinc-400")}
                >
                  {item.icon}
                  {item.label.split(" ")[0]}
                  {score !== null && <span className={cn("font-mono", TONE_TEXT[scoreTone(score)])}>{score}</span>}
                </button>
              );
            })}
          </div>
          <div className="mx-auto max-w-[1400px] px-4 py-6 lg:px-8">{children}</div>
        </main>
      </div>

      <SettingsModal key={settingsOpen ? "open" : "closed"} open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset sandbox?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setResetOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                resetSandbox();
                setResetOpen(false);
                onNavigate("workbench");
              }}
            >
              <RotateCcw className="h-4 w-4" /> Reset
            </Button>
          </>
        }
      >
        <p className="text-sm text-zinc-400">
          This clears the saved blueprint and the audit log from this browser and reloads the InvoiceFlow preset. Your BYOK settings are kept.
        </p>
      </Modal>
      <Toasts />
    </div>
  );
}
