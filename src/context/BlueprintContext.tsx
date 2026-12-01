"use client";

/**
 * The Bloodstream: one `ProjectBlueprint` shared by every organ.
 *
 * - Every change goes through `mutate` (or `replaceBlueprint`), which bumps
 *   the revision, persists to localStorage and appends a SHA-256 chained
 *   audit entry.
 * - Scores, findings, costs and generated files are derived with `useMemo`,
 *   so all organs re-render from the same revision immediately.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  AuditCategory,
  AuditEntry,
  ChainVerification,
  GeneratedFile,
  PresetId,
  ProjectBlueprint,
  ReadinessReport,
  SecurityScanResult,
  StackPreferences,
} from "@/types/blueprint";
import { BLUEPRINT_SCHEMA_VERSION } from "@/types/blueprint";
import { buildPreset, getPresetMeta } from "@/data/presets";
import { synthesizeBlueprint, type SynthesisHints } from "@/lib/engines/synthesizer";
import { applyAllSecurityPatches, applySecurityPatch, describePatch, scanBlueprint } from "@/lib/engines/securityEngine";
import { computeReadiness } from "@/lib/engines/readiness";
import { estimateCosts, type FinOpsEstimate } from "@/lib/engines/finops";
import { summarizePendingMigrations, type PendingRiskSummary } from "@/lib/engines/migrationSimulator";
import { appendAuditEntry, simulateTamper, verifyChain } from "@/lib/engines/auditChain";
import { generateProjectFiles } from "@/lib/fileTree";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type LlmProvider = "openai" | "anthropic";

export interface ByokSettings {
  provider: LlmProvider;
  model: string;
  apiKey: string;
  /** Persist the key in localStorage instead of sessionStorage. */
  rememberKey: boolean;
}

export interface AuditEvent {
  category: AuditCategory;
  action: string;
  detail?: string;
}

export interface Toast {
  id: number;
  message: string;
  tone: "good" | "warn" | "bad" | "info";
  delta?: number;
}

export interface LastChange {
  action: string;
  delta: number;
  revision: number;
}

export interface StitchRequest {
  prompt: string;
  name?: string;
  stack: StackPreferences;
  multiTenant?: boolean;
}

export interface StitchResult {
  enhanced: boolean;
  reason?: string;
}

interface BlueprintContextValue {
  blueprint: ProjectBlueprint;
  hydrated: boolean;

  readiness: ReadinessReport;
  security: SecurityScanResult;
  cost: FinOpsEstimate;
  pending: PendingRiskSummary;
  files: GeneratedFile[];

  mutate: (updater: (bp: ProjectBlueprint) => ProjectBlueprint, event: AuditEvent) => void;
  replaceBlueprint: (bp: ProjectBlueprint, event: AuditEvent) => void;
  stitch: (req: StitchRequest) => Promise<StitchResult>;
  loadPreset: (id: PresetId) => void;
  patchFinding: (findingId: string) => void;
  patchAll: () => void;
  resetSandbox: () => void;

  audit: AuditEntry[];
  verification: ChainVerification | null;
  tamperedIndex: number | null;
  verifyAudit: () => Promise<ChainVerification>;
  tamperAudit: () => void;
  undoTamper: () => void;

  settings: ByokSettings;
  updateSettings: (patch: Partial<ByokSettings>) => void;

  toasts: Toast[];
  notify: (message: string, tone?: Toast["tone"], delta?: number) => void;
  dismissToast: (id: number) => void;
  lastChange: LastChange | null;
  stitching: boolean;
}

/* ------------------------------------------------------------------ */
/* Persistence                                                         */
/* ------------------------------------------------------------------ */

const KEYS = {
  blueprint: `frankenstack:v${BLUEPRINT_SCHEMA_VERSION}:blueprint`,
  audit: `frankenstack:v${BLUEPRINT_SCHEMA_VERSION}:audit`,
  tamper: `frankenstack:v${BLUEPRINT_SCHEMA_VERSION}:tamper`,
  settings: "frankenstack:settings",
  apiKey: "frankenstack:byok-key",
} as const;

/** Fixed time for the server-rendered default so SSR and first client render match. */
const DEFAULT_SEED_TIME = "2025-01-15T09:00:00.000Z";
const DEFAULT_PRESET: PresetId = "invoiceflow";

const DEFAULT_SETTINGS: ByokSettings = { provider: "openai", model: "", apiKey: "", rememberKey: false };

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or storage disabled: the sandbox keeps working in memory.
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isBlueprint(v: unknown): v is ProjectBlueprint {
  if (!isRecord(v)) return false;
  return (
    v.schemaVersion === BLUEPRINT_SCHEMA_VERSION &&
    typeof v.name === "string" &&
    typeof v.slug === "string" &&
    Array.isArray(v.tables) &&
    Array.isArray(v.env) &&
    Array.isArray(v.migrations) &&
    isRecord(v.api) &&
    Array.isArray((v.api as Record<string, unknown>).resources) &&
    isRecord(v.design) &&
    isRecord(v.devops) &&
    isRecord(v.stack) &&
    isRecord(v.ai)
  );
}

function isAuditChain(v: unknown): v is AuditEntry[] {
  return (
    Array.isArray(v) &&
    v.every((e) => isRecord(e) && typeof e.hash === "string" && typeof e.prevHash === "string" && typeof e.index === "number" && typeof e.detail === "string")
  );
}

/* ------------------------------------------------------------------ */
/* Provider                                                            */
/* ------------------------------------------------------------------ */

const BlueprintContext = createContext<BlueprintContextValue | null>(null);

export function BlueprintProvider({ children }: { children: ReactNode }) {
  const [blueprint, setBlueprint] = useState<ProjectBlueprint>(() => buildPreset(DEFAULT_PRESET, DEFAULT_SEED_TIME));
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [verification, setVerification] = useState<ChainVerification | null>(null);
  const [tamperBackup, setTamperBackup] = useState<{ index: number; entry: AuditEntry } | null>(null);
  const [settings, setSettings] = useState<ByokSettings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [lastChange, setLastChange] = useState<LastChange | null>(null);
  const [stitching, setStitching] = useState(false);

  // Refs give synchronous access to the latest values inside async audit work.
  const bpRef = useRef(blueprint);
  const auditRef = useRef<AuditEntry[]>([]);
  const auditQueue = useRef<Promise<void>>(Promise.resolve());
  const hydratedOnce = useRef(false);
  const toastId = useRef(0);

  /* ---------------- toasts ---------------- */

  const dismissToast = useCallback((id: number) => {
    setToasts((ts) => ts.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: Toast["tone"] = "info", delta?: number) => {
      const id = ++toastId.current;
      setToasts((ts) => [...ts.slice(-3), { id, message, tone, delta }]);
      setTimeout(() => dismissToast(id), 4200);
    },
    [dismissToast],
  );

  /* ---------------- audit ---------------- */

  const enqueueAudit = useCallback((event: AuditEvent, snapshot: ProjectBlueprint) => {
    auditQueue.current = auditQueue.current
      .then(async () => {
        const next = await appendAuditEntry(auditRef.current, { category: event.category, action: event.action, detail: event.detail ?? event.action }, snapshot);
        auditRef.current = next;
        setAudit(next);
        writeJson(KEYS.audit, next);
      })
      .catch((error: unknown) => {
        console.error("[audit] failed to append entry", error);
      });
  }, []);

  /* ---------------- hydration ---------------- */

  useEffect(() => {
    if (hydratedOnce.current) return;
    hydratedOnce.current = true;

    const storedBp = readJson(KEYS.blueprint);
    const storedAudit = readJson(KEYS.audit);
    const storedTamper = readJson(KEYS.tamper);
    const storedSettings = readJson(KEYS.settings);

    let key = "";
    try {
      key = window.sessionStorage.getItem(KEYS.apiKey) ?? window.localStorage.getItem(KEYS.apiKey) ?? "";
    } catch {
      key = "";
    }
    if (isRecord(storedSettings)) {
      setSettings({
        provider: storedSettings.provider === "anthropic" ? "anthropic" : "openai",
        model: typeof storedSettings.model === "string" ? storedSettings.model.slice(0, 80) : "",
        rememberKey: storedSettings.rememberKey === true,
        apiKey: key,
      });
    } else if (key) {
      setSettings((s) => ({ ...s, apiKey: key }));
    }

    if (isBlueprint(storedBp) && isAuditChain(storedAudit) && storedAudit.length > 0) {
      bpRef.current = storedBp;
      auditRef.current = storedAudit;
      setBlueprint(storedBp);
      setAudit(storedAudit);
      if (isRecord(storedTamper) && typeof storedTamper.index === "number" && isRecord(storedTamper.entry)) {
        setTamperBackup(storedTamper as unknown as { index: number; entry: AuditEntry });
      }
    } else {
      const fresh = buildPreset(DEFAULT_PRESET);
      bpRef.current = fresh;
      setBlueprint(fresh);
      writeJson(KEYS.blueprint, fresh);
      enqueueAudit({ category: "system", action: "Sandbox initialized", detail: `Loaded preset ${fresh.name} (revision ${fresh.revision})` }, fresh);
    }
    setHydrated(true);
  }, [enqueueAudit]);

  /* ---------------- core mutations ---------------- */

  const commit = useCallback(
    (next: ProjectBlueprint, event: AuditEvent, previous: ProjectBlueprint | null) => {
      bpRef.current = next;
      setBlueprint(next);
      writeJson(KEYS.blueprint, next);
      enqueueAudit(event, next);
      setVerification(null);
      if (previous) {
        const delta = computeReadiness(next).overall - computeReadiness(previous).overall;
        setLastChange({ action: event.action, delta, revision: next.revision });
      } else {
        setLastChange({ action: event.action, delta: 0, revision: next.revision });
      }
    },
    [enqueueAudit],
  );

  const mutate = useCallback(
    (updater: (bp: ProjectBlueprint) => ProjectBlueprint, event: AuditEvent) => {
      const prev = bpRef.current;
      const updated = updater(prev);
      if (updated === prev) return;
      const next: ProjectBlueprint = { ...updated, revision: prev.revision + 1, updatedAt: new Date().toISOString() };
      commit(next, event, prev);
    },
    [commit],
  );

  const replaceBlueprint = useCallback(
    (bp: ProjectBlueprint, event: AuditEvent) => {
      const prev = bpRef.current;
      const now = new Date().toISOString();
      commit({ ...bp, revision: 1, updatedAt: now }, event, prev);
    },
    [commit],
  );

  const loadPreset = useCallback(
    (id: PresetId) => {
      const bp = buildPreset(id);
      const meta = getPresetMeta(id);
      replaceBlueprint(bp, { category: "preset", action: `Loaded preset ${meta.name}`, detail: `${meta.category}: ${bp.tables.length} tables, ${bp.api.resources.length} API resources` });
      notify(`${meta.name} stitched. Score ${computeReadiness(bp).overall}/100.`, "info");
    },
    [replaceBlueprint, notify],
  );

  const stitch = useCallback(
    async (req: StitchRequest): Promise<StitchResult> => {
      const prompt = req.prompt.trim();
      if (prompt.length < 3) {
        notify("Describe the app in a few words first.", "warn");
        return { enhanced: false, reason: "empty-prompt" };
      }
      setStitching(true);
      let hints: SynthesisHints | null = null;
      let reason: string | undefined;
      try {
        if (settings.apiKey) {
          try {
            const res = await fetch("/api/enhance", {
              method: "POST",
              headers: { "content-type": "application/json", "x-byok-key": settings.apiKey },
              body: JSON.stringify({ prompt, provider: settings.provider, model: settings.model || undefined }),
            });
            const data = (await res.json()) as { hints?: SynthesisHints | null; reason?: string };
            hints = data.hints ?? null;
            reason = hints ? undefined : data.reason ?? `status ${res.status}`;
          } catch {
            reason = "network-error";
          }
        }
        const bp = synthesizeBlueprint({
          prompt,
          name: req.name,
          stack: req.stack,
          multiTenant: req.multiTenant,
          hints,
        });
        const source = hints ? `BYOK ${settings.provider} + deterministic synthesizer` : "deterministic synthesizer";
        replaceBlueprint(bp, {
          category: "generate",
          action: `Stitched blueprint ${bp.name}`,
          detail: `${source}: ${bp.tables.length} tables, ${bp.api.resources.length} API resources, stack ${bp.stack.database}${bp.stack.docker ? "+docker" : ""}${bp.stack.aws ? "+aws" : "+vercel"}`,
        });
        if (settings.apiKey && !hints) notify(`LLM enhancement unavailable (${reason}). Used the deterministic synthesizer.`, "warn");
        else notify(`${bp.name} stitched${hints ? " with LLM hints" : ""}. Score ${computeReadiness(bp).overall}/100.`, "good");
        return { enhanced: Boolean(hints), reason };
      } finally {
        setStitching(false);
      }
    },
    [settings, replaceBlueprint, notify],
  );

  const patchFinding = useCallback(
    (findingId: string) => {
      const finding = scanBlueprint(bpRef.current).findings.find((f) => f.id === findingId);
      if (!finding) return;
      const before = computeReadiness(bpRef.current).overall;
      mutate((bp) => applySecurityPatch(bp, finding), { category: "security", action: `Auto-patched ${finding.checkId}`, detail: describePatch(finding) });
      const after = computeReadiness(bpRef.current).overall;
      notify(describePatch(finding), "good", after - before);
    },
    [mutate, notify],
  );

  const patchAll = useCallback(() => {
    const { patched } = applyAllSecurityPatches(bpRef.current);
    if (patched.length === 0) {
      notify("No open findings to patch.", "info");
      return;
    }
    const before = computeReadiness(bpRef.current).overall;
    mutate((bp) => applyAllSecurityPatches(bp).blueprint, {
      category: "security",
      action: `Auto-patched ${patched.length} findings`,
      detail: patched.map(describePatch).join("; ").slice(0, 480),
    });
    const after = computeReadiness(bpRef.current).overall;
    notify(`Patched ${patched.length} findings.`, "good", after - before);
  }, [mutate, notify]);

  const resetSandbox = useCallback(() => {
    try {
      window.localStorage.removeItem(KEYS.blueprint);
      window.localStorage.removeItem(KEYS.audit);
      window.localStorage.removeItem(KEYS.tamper);
    } catch {
      // Storage unavailable: in-memory reset still applies.
    }
    const fresh = buildPreset(DEFAULT_PRESET);
    auditRef.current = [];
    auditQueue.current = Promise.resolve();
    setAudit([]);
    setVerification(null);
    setTamperBackup(null);
    setLastChange(null);
    bpRef.current = fresh;
    setBlueprint(fresh);
    writeJson(KEYS.blueprint, fresh);
    enqueueAudit({ category: "system", action: "Sandbox reset", detail: `Cleared local state and reloaded preset ${fresh.name}` }, fresh);
    notify("Sandbox reset to InvoiceFlow.", "info");
  }, [enqueueAudit, notify]);

  /* ---------------- audit chain demo ---------------- */

  const verifyAudit = useCallback(async () => {
    await auditQueue.current;
    const result = await verifyChain(auditRef.current);
    setVerification(result);
    if (result.valid) notify(`Chain verified: ${auditRef.current.length} entries intact.`, "good");
    else notify(`Tamper detected at entry #${result.brokenIndex}.`, "bad");
    return result;
  }, [notify]);

  const tamperAudit = useCallback(() => {
    const chain = auditRef.current;
    if (chain.length < 2) {
      notify("Make at least one change first so there is history to tamper with.", "warn");
      return;
    }
    const { chain: tampered, tamperedIndex } = simulateTamper(chain);
    if (tamperedIndex === null) return;
    const original = chain[tamperedIndex];
    if (!original) return;
    const backup = { index: tamperedIndex, entry: original };
    auditRef.current = tampered;
    setAudit(tampered);
    setTamperBackup(backup);
    setVerification(null);
    writeJson(KEYS.audit, tampered);
    writeJson(KEYS.tamper, backup);
    notify(`Entry #${tamperedIndex} silently edited. Run Verify Chain.`, "warn");
  }, [notify]);

  const undoTamper = useCallback(() => {
    if (!tamperBackup) return;
    const restored = auditRef.current.map((e, i) => (i === tamperBackup.index ? tamperBackup.entry : e));
    auditRef.current = restored;
    setAudit(restored);
    setTamperBackup(null);
    setVerification(null);
    writeJson(KEYS.audit, restored);
    try {
      window.localStorage.removeItem(KEYS.tamper);
    } catch {
      // ignore
    }
    notify(`Entry #${tamperBackup.index} restored from backup.`, "info");
  }, [tamperBackup, notify]);

  /* ---------------- settings ---------------- */

  const updateSettings = useCallback((patch: Partial<ByokSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch, model: (patch.model ?? prev.model).slice(0, 80) };
      writeJson(KEYS.settings, { provider: next.provider, model: next.model, rememberKey: next.rememberKey });
      try {
        window.sessionStorage.removeItem(KEYS.apiKey);
        window.localStorage.removeItem(KEYS.apiKey);
        if (next.apiKey) (next.rememberKey ? window.localStorage : window.sessionStorage).setItem(KEYS.apiKey, next.apiKey);
      } catch {
        // Storage disabled: key lives in memory for this tab only.
      }
      return next;
    });
  }, []);

  /* ---------------- derived ---------------- */

  const readiness = useMemo(() => computeReadiness(blueprint), [blueprint]);
  const security = useMemo(() => scanBlueprint(blueprint), [blueprint]);
  const cost = useMemo(() => estimateCosts(blueprint), [blueprint]);
  const pending = useMemo(() => summarizePendingMigrations(blueprint), [blueprint]);
  const files = useMemo(() => generateProjectFiles(blueprint), [blueprint]);

  const value = useMemo<BlueprintContextValue>(
    () => ({
      blueprint,
      hydrated,
      readiness,
      security,
      cost,
      pending,
      files,
      mutate,
      replaceBlueprint,
      stitch,
      loadPreset,
      patchFinding,
      patchAll,
      resetSandbox,
      audit,
      verification,
      tamperedIndex: tamperBackup?.index ?? null,
      verifyAudit,
      tamperAudit,
      undoTamper,
      settings,
      updateSettings,
      toasts,
      notify,
      dismissToast,
      lastChange,
      stitching,
    }),
    [blueprint, hydrated, readiness, security, cost, pending, files, mutate, replaceBlueprint, stitch, loadPreset, patchFinding, patchAll, resetSandbox, audit, verification, tamperBackup, verifyAudit, tamperAudit, undoTamper, settings, updateSettings, toasts, notify, dismissToast, lastChange, stitching],
  );

  return <BlueprintContext.Provider value={value}>{children}</BlueprintContext.Provider>;
}

export function useBlueprint(): BlueprintContextValue {
  const ctx = useContext(BlueprintContext);
  if (!ctx) throw new Error("useBlueprint must be used inside <BlueprintProvider>");
  return ctx;
}
