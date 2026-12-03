"use client";

/** Analyze an existing SaaS (GitHub repo and/or live URL) and connect AI agents over MCP or REST. */
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Github, Globe, Loader2, Plug, ScanSearch, XCircle } from "lucide-react";
import type { AnalysisReport, Finding } from "@/lib/analyzer/types";
import type { ProjectBlueprint } from "@/types/blueprint";
import { useBlueprint } from "@/context/BlueprintContext";
import bench from "../../benchmark/results.json";
import { Badge, Button, CodeBlock, CopyButton, EmptyState, OrganHeader, Panel, Score, Segmented, cn, downloadText, inputClass, severityTone } from "@/components/ui";

interface Result {
  repo?: AnalysisReport;
  website?: AnalysisReport;
  blueprint?: ProjectBlueprint;
  importError?: string;
  errors: Array<{ target: string; error: string }>;
}

export function AppAnalyzer({ onOpenOrgans }: { onOpenOrgans?: () => void }) {
  const [repo, setRepo] = useState("");
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [deps, setDeps] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/analyze", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token.trim() ? { "x-github-token": token.trim() } : {}) },
        body: JSON.stringify({ repo: repo.trim() || undefined, url: url.trim() || undefined, checkDependencies: deps, importBlueprint: Boolean(repo.trim()) }),
      });
      const data = (await res.json()) as Result & { error?: string };
      if (data.error) setError(data.error);
      else setResult(data);
    } catch {
      setError("Could not reach the analyzer. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const reports = [result?.repo, result?.website].filter((r): r is AnalysisReport => Boolean(r));

  return (
    <div className="space-y-6">
      <OrganHeader
        title="Analyze an existing app"
        description="Point FrankenStack at a GitHub repo, a live URL, or both. You get findings with file and line, fixes, and a task list your AI coding agent can work through. Agents can call the same checks over MCP or the REST API."
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Panel title="What to analyze" icon={<ScanSearch className="h-4 w-4" />} subtitle="Read-only. The repo is downloaded once; the site gets a single normal page visit.">
          <div className="space-y-4">
            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-ash-400"><Github className="h-3.5 w-3.5" /> GitHub repository</span>
              <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repo or https://github.com/owner/repo/tree/main" className={cn(inputClass, "font-mono")} spellCheck={false} />
            </label>
            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-ash-400"><Globe className="h-3.5 w-3.5" /> Live website</span>
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-app.com" className={cn(inputClass, "font-mono")} spellCheck={false} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-ash-400">GitHub token (only for private repos)</span>
              <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Fine-grained token with read-only Contents access" className={cn(inputClass, "font-mono")} autoComplete="off" />
              <span className="block text-2xs text-ash-500">Sent once in a header for this request. Not saved in the browser or on the server.</span>
            </label>
            <label className="flex items-center gap-2 text-sm text-ash-200">
              <input type="checkbox" checked={deps} onChange={(e) => setDeps(e.target.checked)} />
              Check npm dependencies for known vulnerabilities (OSV.dev)
            </label>
            <p className="text-2xs leading-relaxed text-ash-500">Only analyze apps you own or are allowed to test. Website checks are passive: no login, crawling or attack traffic.</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" onClick={() => void run()} disabled={busy || (!repo.trim() && !url.trim())}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />} {busy ? "Analyzing…" : "Analyze app"}
              </Button>
              <Button variant="ghost" onClick={() => { setRepo("OWASP/NodeGoat"); setUrl(""); }}>Try a deliberately vulnerable repo</Button>
            </div>
            {error && <p className="flex items-center gap-2 text-sm text-rose-300"><XCircle className="h-4 w-4" /> {error}</p>}
          </div>
        </Panel>
        <ConnectPanel />
      </div>
      <BenchmarkPanel />
      {result?.errors.map((e) => (
        <p key={e.target} className="flex items-center gap-2 rounded-md border border-rose-400/30 bg-rose-500/5 px-4 py-3 text-sm text-rose-200"><AlertTriangle className="h-4 w-4 shrink-0" /> {e.target}: {e.error}</p>
      ))}
      {result?.blueprint && <ImportCard blueprint={result.blueprint} onOpen={onOpenOrgans} />}
      {result?.importError && result.repo && <p className="text-xs text-ash-400">Import into the organs was skipped: {result.importError}</p>}
      {reports.length > 0 ? reports.map((r) => <ReportView key={r.target} report={r} />) : !busy && <EmptyState icon={<ScanSearch className="h-6 w-6" />} title="No analysis yet" description="Enter a repo or URL above. Results show here and are returned as JSON and Markdown to agents over the API." />}
    </div>
  );
}

/** The bridge between the two halves: the analyzed repo becomes the blueprint every organ works on. */
function ImportCard({ blueprint, onOpen }: { blueprint: ProjectBlueprint; onOpen?: () => void }) {
  const { replaceBlueprint, notify } = useBlueprint();
  const s = blueprint.importSummary;
  if (!s) return null;
  const rlsOff = blueprint.tables.filter((t) => !t.rlsEnabled).length;
  const open = () => {
    replaceBlueprint(blueprint, { category: "generate", action: `Imported ${s.source}`, detail: `${s.tables} tables, ${s.routes} routes, ${s.envVars} env vars from ${s.sqlFiles} SQL files` });
    notify(`${blueprint.name} is now the live blueprint. Every organ is working on your real app.`, "good");
    onOpen?.();
  };
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-copper-400/40 bg-ash-900 px-5 py-4">
      <div className="min-w-0">
        <h3 className="text-[0.9375rem] font-semibold text-ash-50">Open {blueprint.name} in the five organs</h3>
        <p className="mt-1 text-sm text-ash-400">
          Reconstructed {s.tables} table{s.tables === 1 ? "" : "s"} ({rlsOff} without RLS), {s.routes} route{s.routes === 1 ? "" : "s"} and {s.envVars} env var{s.envVars === 1 ? "" : "s"}. Dry-run migrations against your real schema, patch your real routes and cost your real stack.
        </p>
        {s.skipped.length > 0 && <p className="mt-1 text-2xs text-ash-500">Not imported: {s.skipped.join(" ")}</p>}
      </div>
      <Button variant="primary" onClick={open}>
        <Plug className="h-4 w-4" /> Open in the organs
      </Button>
    </section>
  );
}

const VERDICT_TONE = { go: "good", conditional: "warn", "no-go": "bad" } as const;
const SEVERITIES: Array<Finding["severity"] | "all"> = ["all", "critical", "high", "medium", "low", "info"];

function ReportView({ report }: { report: AnalysisReport }) {
  const [filter, setFilter] = useState<(typeof SEVERITIES)[number]>("all");
  const shown = filter === "all" ? report.findings : report.findings.filter((f) => f.severity === filter);
  const counts = (s: Finding["severity"]) => report.findings.filter((f) => f.severity === s).length;
  return (
    <Panel
      title={report.target}
      icon={report.kind === "repo" ? <Github className="h-4 w-4" /> : <Globe className="h-4 w-4" />}
      subtitle={`${report.stack.join(", ") || "stack not detected"} · ${Object.entries(report.stats).map(([k, v]) => `${v} ${k.replace(/([A-Z])/g, " $1").toLowerCase()}`).join(" · ")} · ${(report.durationMs / 1000).toFixed(1)} s`}
      actions={
        <>
          <CopyButton text={report.agentBrief} label="Copy agent brief" />
          <Button size="sm" variant="ghost" onClick={() => downloadText(`frankenstack-${report.kind}-brief.md`, report.agentBrief)}>Download .md</Button>
        </>
      }
    >
      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <Score score={report.score} label="readiness" />
        <div>
          <Badge tone={VERDICT_TONE[report.verdict]} className="text-xs">{report.verdict.toUpperCase()}</Badge>
          <p className="mt-2 text-xs text-ash-400">{report.findings.length} findings · {counts("critical")} critical · {counts("high")} high · {counts("medium")} medium</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {report.categories.map((c) => (
            <div key={c.category} className="text-xs">
              <p className="capitalize text-ash-400">{c.category}</p>
              <p className={cn("text-base font-semibold tabular-nums", c.score >= 85 ? "text-emerald-300" : c.score >= 65 ? "text-amber-300" : "text-rose-400")}>{c.score}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-ash-800 pt-4">
        <Segmented size="sm" value={filter} onChange={setFilter} options={SEVERITIES.map((s) => ({ value: s, label: s === "all" ? `All (${report.findings.length})` : `${s} (${counts(s)})` }))} />
      </div>
      {shown.length === 0 ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Nothing at this level.</p>
      ) : (
        <ul className="mt-4 divide-y divide-ash-800">
          {shown.map((f, i) => (
            <li key={`${f.rule}:${f.location}:${f.line ?? i}`} className="grid gap-2 py-3 sm:grid-cols-[88px_minmax(0,1fr)]">
              <div><Badge tone={severityTone(f.severity === "info" ? "low" : f.severity)} className="capitalize">{f.severity}</Badge></div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-ash-50">{f.title}</p>
                <p className="mt-0.5 truncate font-mono text-2xs text-sky-300">{f.location}{f.line ? `:${f.line}` : ""} <span className="font-sans text-ash-500">· {f.category} · confidence {f.confidence}</span></p>
                {f.evidence && <p className="mt-1.5 truncate rounded bg-ash-950 px-2 py-1 font-mono text-2xs text-ash-300">{f.evidence}</p>}
                <p className="mt-1.5 text-xs leading-relaxed text-ash-400">{f.explanation}</p>
                <p className="mt-1 text-xs leading-relaxed text-ash-200"><span className="text-emerald-300">Fix:</span> {f.fix}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 rounded-md border border-dashed border-ash-700 p-3">
        <p className="text-xs font-medium text-ash-300">Not checked</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-2xs leading-relaxed text-ash-500">{report.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
      </div>
    </Panel>
  );
}

type Client = "kiro" | "claude" | "cursor" | "rest";

function ConnectPanel() {
  const [client, setClient] = useState<Client>("kiro");
  const [origin, setOrigin] = useState("https://frankenstack-phi.vercel.app");
  useEffect(() => setOrigin(window.location.origin), []);
  const mcp = `${origin}/api/mcp`;
  const json = (o: unknown) => JSON.stringify(o, null, 2);
  const snippets: Record<Client, { path: string; language: string; code: string; note: string }> = {
    kiro: { path: ".kiro/settings/mcp.json", language: "json", note: "Workspace or ~/.kiro/settings/mcp.json. Then ask Kiro: \"Run analyze_saas on my repo and site and fix the findings.\"", code: json({ mcpServers: { frankenstack: { url: mcp } } }) },
    claude: { path: "terminal", language: "bash", note: "Claude Code. For private repos add --header \"X-GitHub-Token: <token>\".", code: `claude mcp add --transport http frankenstack ${mcp}` },
    cursor: { path: "~/.cursor/mcp.json", language: "json", note: "Cursor, Windsurf and other clients that accept a remote MCP URL.", code: json({ mcpServers: { frankenstack: { url: mcp } } }) },
    rest: { path: "terminal", language: "bash", note: "Any agent or CI job. Drop ?format=markdown for the full JSON report.", code: `curl -X POST "${origin}/api/v1/analyze?format=markdown" \\\n  -H "content-type: application/json" \\\n  -d '{"repo":"owner/repo","url":"https://your-app.com"}'` },
  };
  const s = snippets[client];
  return (
    <Panel title="Connect your AI agent" icon={<Plug className="h-4 w-4" />} subtitle="MCP tools: analyze_repository, analyze_website, analyze_saas">
      <Segmented size="sm" value={client} onChange={setClient} options={[{ value: "kiro", label: "Kiro" }, { value: "claude", label: "Claude Code" }, { value: "cursor", label: "Cursor" }, { value: "rest", label: "REST API" }]} />
      <div className="mt-3">
        <CodeBlock code={s.code} path={s.path} language={s.language} maxHeight={200} downloadable={false} />
      </div>
      <p className="mt-2 text-2xs leading-relaxed text-ash-400">{s.note}</p>
    </Panel>
  );
}

interface BenchRow { tool: string; tp: number; fn: number; fp: number; tpr: number; fpr: number }

/** Public, reproducible accuracy numbers (scripts/benchmark.ts writes benchmark/results.json). */
export function BenchmarkPanel() {
  const b = bench as unknown as {
    benchmark: string;
    ranAt: string;
    frankenstack: Omit<BenchRow, "tool">;
    reference: BenchRow[];
    heldOut: { flagged: number; total: number; note: string };
  };
  const rows: BenchRow[] = [{ tool: "FrankenStack", ...b.frankenstack }, ...b.reference];
  return (
    <Panel title="How accurate is it?" icon={<CheckCircle2 className="h-4 w-4" />} subtitle={`Ground truth: ${b.benchmark} · run ${b.ranAt.slice(0, 10)} · reproduce with npx tsx scripts/benchmark.ts`}>
      <div className="code-scroll overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="text-2xs font-medium text-ash-400">
            <tr className="border-b border-ash-800">
              <th className="py-2 pr-3 font-medium">Tool</th>
              <th className="px-3 py-2 font-medium">Detected</th>
              <th className="px-3 py-2 font-medium">Missed</th>
              <th className="px-3 py-2 font-medium">False alarms</th>
              <th className="py-2 pl-3 font-medium">Recall</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((r, i) => (
              <tr key={r.tool} className={cn("border-b border-ash-800/70", i === 0 && "text-ash-50")}>
                <td className="py-2 pr-3">{r.tool}</td>
                <td className="px-3 py-2">{r.tp}/{r.tp + r.fn}</td>
                <td className="px-3 py-2">{r.fn}</td>
                <td className="px-3 py-2">{r.fp}</td>
                <td className="py-2 pl-3">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-ash-800"><div className="h-full rounded-full" style={{ width: `${r.tpr * 100}%`, background: i === 0 ? "#e8925a" : "#6b6157" }} /></div>
                    {Math.round(r.tpr * 100)}%
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-ash-400">
        Held-out check on the same project&apos;s real shop code: {b.heldOut.flagged} of {b.heldOut.total} documented vulnerabilities have a finding in their file. Some FrankenStack rules were written after studying these seeds, so treat the seed score as optimistic and the held-out number as the honest one. semgrep and njsscan numbers are the benchmark authors&apos; published baselines.
      </p>
    </Panel>
  );
}
