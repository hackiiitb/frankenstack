/**
 * Local FrankenStack audit, used by Kiro hooks and CI.
 *   npx tsx scripts/audit.ts [dir] [--file <path>] [--no-deps] [--fail-on high]
 * With --file, only findings in that file are printed (for PostFileSave hooks).
 * Exits 1 when a finding at or above --fail-on remains.
 */
import path from "node:path";
import { analyzeDirectory } from "@/lib/analyzer";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const dir = path.resolve(args.find((a, i) => !a.startsWith("--") && !["--file", "--fail-on"].includes(args[i - 1] ?? "")) ?? ".");
const only = flag("--file");
const failOn = flag("--fail-on") ?? "high";
const order = ["critical", "high", "medium", "low", "info"];

analyzeDirectory(dir, { checkDependencies: !args.includes("--no-deps") }).then((r) => {
  const rel = only ? path.relative(dir, path.resolve(only)).split(path.sep).join("/") : null;
  const findings = rel ? r.findings.filter((f) => f.location === rel) : r.findings;
  if (rel) {
    if (findings.length === 0) console.log(`FrankenStack: no findings in ${rel}.`);
    for (const f of findings) console.log(`[${f.severity}] ${f.location}${f.line ? `:${f.line}` : ""} ${f.title} (${f.rule}, confidence ${f.confidence})\n  fix: ${f.fix}`);
  } else {
    console.log(r.agentBrief);
  }
  const blocking = findings.filter((f) => order.indexOf(f.severity) <= order.indexOf(failOn));
  process.exitCode = blocking.length ? 1 : 0;
});
