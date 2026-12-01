"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Fingerprint,
  History,
  Link2,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Syringe,
  TriangleAlert,
  Undo2,
  Wand2,
  XCircle,
} from "lucide-react";
import type { AuditEntry, GeneratedFile, SecurityCheckId, SecurityFinding, Severity } from "@/types/blueprint";
import { useBlueprint } from "@/context/BlueprintContext";
import { applySecurityPatch, describePatch } from "@/lib/engines/securityEngine";
import { GENESIS_HASH, shortDigest } from "@/lib/engines/auditChain";
import { generateProjectFiles } from "@/lib/fileTree";
import { compactDiff, diffLines } from "@/lib/diff";
import { Badge, Button, EmptyState, OrganHeader, Panel, StatusDot, cn, severityTone, type Tone } from "@/components/ui";

const SEVERITY_ORDER: Severity[] = ["critical", "high", "medium", "low"];

function fileForFinding(f: SecurityFinding, files: GeneratedFile[]): GeneratedFile | undefined {
  if (f.targetKind === "table") return files.find((x) => x.path.endsWith("_rls_policies.sql"));
  return files.find((x) => x.path === f.target);
}

/* ------------------------------------------------------------------ */
/* Patch preview                                                       */
/* ------------------------------------------------------------------ */

function PatchPreview({ finding }: { finding: SecurityFinding }) {
  const { blueprint, files } = useBlueprint();
  const diff = useMemo(() => {
    const before = fileForFinding(finding, files);
    if (!before) return null;
    const afterFiles = generateProjectFiles(applySecurityPatch(blueprint, finding));
    const after = afterFiles.find((x) => x.path === before.path);
    if (!after) return null;
    const lines = diffLines(before.content, after.content);
    return { path: before.path, lines: compactDiff(lines, 2), added: lines.filter((l) => l.kind === "add").length, removed: lines.filter((l) => l.kind === "del").length };
  }, [blueprint, files, finding]);

  if (!diff) return <p className="text-xs text-zinc-500">No file preview for this finding.</p>;
  return (
    <div className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-950">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/70 px-3 py-1.5 font-mono text-[11px]">
        <span className="truncate text-zinc-400">{diff.path}</span>
        <span>
          <span className="text-emerald-400">+{diff.added}</span> <span className="text-rose-400">−{diff.removed}</span>
        </span>
      </div>
      <pre className="code-scroll max-h-72 overflow-auto py-1 font-mono text-[11.5px] leading-[1.6]">
        {diff.lines.map((l, i) =>
          l === null ? (
            <div key={i} className="select-none px-3 text-zinc-600">
              ⋯
            </div>
          ) : (
            <div key={i} className={cn("flex whitespace-pre px-3", l.kind === "add" && "bg-emerald-500/10 text-emerald-200", l.kind === "del" && "bg-rose-500/10 text-rose-300", l.kind === "same" && "text-zinc-400")}>
              <span className="mr-3 w-3 select-none text-zinc-600">{l.kind === "add" ? "+" : l.kind === "del" ? "−" : " "}</span>
              {l.text || " "}
            </div>
          ),
        )}
      </pre>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Findings                                                            */
/* ------------------------------------------------------------------ */

function FindingCard({ finding }: { finding: SecurityFinding }) {
  const { patchFinding } = useBlueprint();
  const [open, setOpen] = useState(false);
  const tone = severityTone(finding.severity);
  return (
    <li className={cn("rounded-md border bg-zinc-950", finding.severity === "critical" ? "border-rose-500/40" : "border-zinc-800")}>
      <div className="flex flex-wrap items-start gap-3 p-3">
        <Badge tone={tone} className="mt-0.5 uppercase">
          {finding.severity}
        </Badge>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-zinc-100">{finding.title}</p>
          <p className="mt-0.5 font-mono text-[11px] text-sky-300">{finding.target}</p>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">{finding.explanation}</p>
          <p className="mt-1.5 text-xs text-zinc-500">
            <span className="text-rose-300/90">Impact:</span> {finding.impact}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">
            <span className="text-emerald-300/90">Fix:</span> {finding.remediation}
          </p>
          <p className="mt-1.5 font-mono text-[10px] text-zinc-600">{finding.reference}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <Button size="sm" variant="primary" onClick={() => patchFinding(finding.id)}>
            <Syringe className="h-3.5 w-3.5" /> Auto-Patch
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-90")} /> Preview diff
          </Button>
        </div>
      </div>
      {open && (
        <div className="border-t border-zinc-800 p-3">
          <p className="mb-2 text-[11px] text-zinc-500">{describePatch(finding)}. The diff below is computed by regenerating the file from the patched blueprint.</p>
          <PatchPreview finding={finding} />
        </div>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Audit log                                                           */
/* ------------------------------------------------------------------ */

const CATEGORY_TONE: Record<AuditEntry["category"], Tone> = {
  generate: "bolt",
  preset: "bolt",
  design: "info",
  api: "info",
  database: "info",
  security: "good",
  devops: "warn",
  system: "neutral",
};

function AuditLog() {
  const { audit, verification, verifyAudit, tamperAudit, undoTamper, tamperedIndex } = useBlueprint();
  const [busy, setBusy] = useState(false);
  const status = (i: number) => verification?.results.find((r) => r.index === i);
  const broken = verification && !verification.valid ? verification.results.find((r) => r.index === verification.brokenIndex) : undefined;
  const rows = [...audit].reverse();

  const verify = async () => {
    setBusy(true);
    try {
      await verifyAudit();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Tamper-evident audit log"
      icon={<Fingerprint className="h-4 w-4" />}
      subtitle={`${audit.length} entries · SHA-256 via crypto.subtle · each hash covers the previous hash`}
      actions={
        <>
          <Button size="sm" variant="primary" onClick={() => void verify()} disabled={busy || audit.length === 0}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />} Verify Chain
          </Button>
          {tamperedIndex === null ? (
            <Button size="sm" variant="danger" onClick={tamperAudit} disabled={audit.length < 2}>
              <TriangleAlert className="h-3.5 w-3.5" /> Simulate Tamper
            </Button>
          ) : (
            <Button size="sm" onClick={undoTamper}>
              <Undo2 className="h-3.5 w-3.5" /> Restore #{tamperedIndex}
            </Button>
          )}
        </>
      }
    >
      {verification && (
        <div className={cn("mb-3 rounded-md border p-3 text-xs animate-in", verification.valid ? "border-emerald-500/30 bg-emerald-500/5" : "border-rose-500/40 bg-rose-500/5")}>
          {verification.valid ? (
            <p className="flex items-center gap-2 font-medium text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> Chain intact: all {verification.results.length} hashes recomputed and every link matches.
            </p>
          ) : (
            <div className="space-y-1.5">
              <p className="flex items-center gap-2 font-medium text-rose-300">
                <XCircle className="h-4 w-4" /> Tampering detected at entry #{verification.brokenIndex}. Every later entry is now untrusted.
              </p>
              {broken && (
                <div className="grid gap-1 font-mono text-[11px] sm:grid-cols-2">
                  <span className="text-zinc-400">
                    stored&nbsp;&nbsp;&nbsp;&nbsp; <span className="text-zinc-200">{shortDigest(broken.storedHash)}</span>
                  </span>
                  <span className="text-zinc-400">
                    recomputed <span className="text-rose-300">{shortDigest(broken.recomputedHash)}</span>
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {audit.length === 0 ? (
        <EmptyState icon={<History className="h-6 w-6" />} title="No entries yet" description="Every generation, toggle and patch is appended here." />
      ) : (
        <div className="code-scroll max-h-[480px] overflow-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="sticky top-0 bg-zinc-900 text-[10px] uppercase tracking-wider text-zinc-500">
              <tr className="border-b border-zinc-800">
                <th className="py-2 pr-2 font-medium">#</th>
                <th className="px-2 py-2 font-medium">Time</th>
                <th className="px-2 py-2 font-medium">Action</th>
                <th className="px-2 py-2 font-medium">Prev hash</th>
                <th className="px-2 py-2 font-medium">Hash</th>
                <th className="py-2 pl-2 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const s = status(e.index);
                const bad = s && s.status !== "ok";
                const after = verification && !verification.valid && verification.brokenIndex !== null && e.index > verification.brokenIndex;
                return (
                  <tr key={e.index} className={cn("border-b border-zinc-800/70 align-top", bad && "bg-rose-500/10", e.index === tamperedIndex && !verification && "bg-amber-500/5")}>
                    <td className="py-2 pr-2 font-mono text-zinc-500">{e.index}</td>
                    <td className="whitespace-nowrap px-2 py-2 font-mono text-zinc-500">{new Date(e.timestamp).toLocaleTimeString()}</td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1.5">
                        <Badge tone={CATEGORY_TONE[e.category]}>{e.category}</Badge>
                        <span className="text-zinc-200">{e.action}</span>
                      </div>
                      <p className={cn("mt-0.5 max-w-[420px] text-[11px]", e.detail.includes("[silently edited") ? "text-amber-300" : "text-zinc-500")}>{e.detail}</p>
                    </td>
                    <td className="px-2 py-2 font-mono text-[10px] text-zinc-600">
                      <span className="inline-flex items-center gap-1">
                        <Link2 className="h-3 w-3" />
                        {e.prevHash === GENESIS_HASH ? "genesis" : shortDigest(e.prevHash)}
                      </span>
                    </td>
                    <td className="px-2 py-2 font-mono text-[10px] text-zinc-400" title={e.hash}>
                      {shortDigest(e.hash)}
                    </td>
                    <td className="py-2 pl-2 text-right">
                      {!s ? (
                        <span className="text-zinc-600">-</span>
                      ) : s.status === "ok" && !after ? (
                        <Badge tone="good">ok</Badge>
                      ) : s.status === "ok" && after ? (
                        <Badge tone="warn">untrusted</Badge>
                      ) : (
                        <Badge tone="bad">{s.status}</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[11px] text-zinc-500">
        hash<sub>n</sub> = SHA-256(index | timestamp | category | action | detail | SHA-256(blueprint) | hash<sub>n−1</sub>). Simulate Tamper edits one stored entry without re-hashing it, the way someone editing the log directly would. Verify Chain recomputes every hash and points to the first one that no longer matches.
      </p>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Organ                                                               */
/* ------------------------------------------------------------------ */

export function SecurityImmune() {
  const { security, readiness, patchAll } = useBlueprint();
  const [filter, setFilter] = useState<SecurityCheckId | null>(null);
  const category = readiness.categories.find((c) => c.key === "security");
  const visible = filter ? security.findings.filter((f) => f.checkId === filter) : security.findings;

  return (
    <div className="space-y-6">
      <OrganHeader
        kicker="Organ 4 · Security · 30%"
        title="Deterministic Security Immune System"
        description="Eight rule-based checks run on every change. Each finding names the exact file or table, explains the risk in plain English, and can be auto-patched in the live blueprint."
        score={category?.score}
        actions={
          security.findings.length > 0 ? (
            <Button variant="primary" onClick={patchAll}>
              <Wand2 className="h-4 w-4" /> Auto-Patch All ({security.findings.length})
            </Button>
          ) : (
            <Badge tone="good">
              <ShieldCheck className="h-3 w-3" /> No open findings
            </Badge>
          )
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SEVERITY_ORDER.map((s) => (
          <div key={s} className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">{s}</p>
            <p className={cn("mt-1 font-mono text-2xl font-semibold tabular-nums", security.counts[s] > 0 ? (s === "critical" || s === "high" ? "text-rose-400" : s === "medium" ? "text-amber-400" : "text-sky-400") : "text-zinc-600")}>{security.counts[s]}</p>
          </div>
        ))}
      </div>

      <Panel title="Immune checks" icon={<ShieldAlert className="h-4 w-4" />} subtitle="Click a check to filter findings" actions={filter && <Button size="sm" variant="ghost" onClick={() => setFilter(null)}>Clear filter</Button>}>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {security.checks.map((c, i) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setFilter(filter === c.id ? null : c.id)}
              disabled={c.passed}
              className={cn(
                "rounded-md border p-3 text-left transition-colors disabled:cursor-default",
                filter === c.id ? "border-lime-400/50 bg-lime-400/5" : c.passed ? "border-emerald-500/20 bg-emerald-500/[0.03]" : "border-rose-500/30 bg-rose-500/5 hover:border-rose-500/50",
              )}
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-zinc-600">{String(i + 1).padStart(2, "0")}</span>
                {c.passed ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <XCircle className="h-4 w-4 text-rose-400" />}
                <span className="ml-auto font-mono text-xs text-zinc-400">{c.passed ? "pass" : `${c.findingCount} open`}</span>
              </div>
              <p className="mt-2 text-xs font-medium text-zinc-100">{c.title}</p>
              <p className="mt-1 text-[11px] leading-snug text-zinc-500">{c.description}</p>
            </button>
          ))}
        </div>
      </Panel>

      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Findings" icon={<StatusDot tone={security.findings.length ? "bad" : "good"} pulse={security.counts.critical > 0} />} subtitle={filter ? `Filtered: ${security.checks.find((c) => c.id === filter)?.title}` : `${security.findings.length} open, sorted by severity`}>
          {visible.length === 0 ? (
            <EmptyState icon={<ShieldCheck className="h-6 w-6 text-emerald-400" />} title="Immune system clear" description="All eight checks pass for the current blueprint. Toggle something off in another organ to watch it come back." />
          ) : (
            <ul className="space-y-3">
              {visible.map((f) => (
                <FindingCard key={f.id} finding={f} />
              ))}
            </ul>
          )}
        </Panel>
        <AuditLog />
      </div>
    </div>
  );
}
