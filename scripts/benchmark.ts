/**
 * SAST benchmark against cr0hn/vulnerable-node's public ground truth
 * (sast/seeds + sast/ground-truth.yaml). Scoring follows that repo's
 * sast/tests/score.js exactly: a seed is a true positive when the tool reports
 * any finding in its file; any finding in a clean-* seed is a false positive.
 *
 *   npx tsx scripts/benchmark.ts            # prints the table, writes benchmark/results.json
 */
import fs from "node:fs";
import { analyzeDirectory } from "@/lib/analyzer";
import { loadRepo } from "@/lib/analyzer/repoSource";
import { analyzeSnapshotForBenchmark } from "@/lib/analyzer";

const REPO = "cr0hn/vulnerable-node";
const REFERENCE = [
  { tool: "semgrep 1.176.1 (p/default)", tp: 10, fn: 2, fp: 1 },
  { tool: "njsscan 1.0.0", tp: 6, fn: 6, fp: 1 },
];

async function main() {
  const snap = await loadRepo(REPO);
  const tmp = fs.mkdtempSync("/tmp/fs-bench-");
  const seeds = snap.files.filter((f) => f.path.startsWith("sast/seeds/"));
  for (const f of seeds) {
    const out = `${tmp}/${f.path.replace("sast/seeds/", "")}`;
    fs.writeFileSync(out, f.content);
  }
  const truthFile = snap.files.find((f) => f.path === "sast/ground-truth.yaml");
  if (!truthFile) throw new Error("ground-truth.yaml not found");
  const expected = [...truthFile.content.matchAll(/- file: (\S+)\n(?:.*\n)*?    cwe: (\S+)/g)].map(([, file, cwe]) => ({ file: file!, cwe: cwe! }));
  const clean = seeds.map((f) => f.path.replace("sast/seeds/", "")).filter((n) => n.startsWith("clean"));

  const report = await analyzeDirectory(tmp, { checkDependencies: false });
  const byFile = new Map<string, string[]>();
  const cwes = new Map<string, Set<string>>();
  for (const f of report.findings) {
    if (!f.location.endsWith(".js")) continue;
    byFile.set(f.location, [...(byFile.get(f.location) ?? []), f.rule]);
    if (f.reference?.startsWith("CWE-")) cwes.set(f.location, new Set([...(cwes.get(f.location) ?? []), f.reference]));
  }

  // Official scoring is file-level. Strict scoring also requires a finding with the seed's CWE.
  const rows = expected.map((e) => ({ ...e, hit: byFile.has(e.file), strict: cwes.get(e.file)?.has(e.cwe) ?? false, rules: byFile.get(e.file) ?? [] }));
  const strictTp = rows.filter((r) => r.strict).length;
  const tp = rows.filter((r) => r.hit).length;
  const fps = clean.filter((c) => byFile.has(c));
  const score = { tp, fn: rows.length - tp, fp: fps.length, tpr: +(tp / rows.length).toFixed(2), fpr: +(tp + fps.length ? fps.length / (tp + fps.length) : 0).toFixed(2) };
  const reference = REFERENCE.map((r) => ({ ...r, tpr: +(r.tp / (r.tp + r.fn)).toFixed(2), fpr: +(r.fp / (r.fp + r.tp)).toFixed(2) }));
  const result: Record<string, unknown> = {
    benchmark: `${REPO} sast/seeds`,
    ranAt: new Date().toISOString(),
    frankenstack: score,
    frankenstackStrict: { tp: strictTp, fn: rows.length - strictTp, tpr: +(strictTp / rows.length).toFixed(2), note: "a finding with the seed's exact CWE must be reported" },
    reference,
    seeds: rows.map((r) => ({ file: r.file, cwe: r.cwe, detected: r.hit, cweMatched: r.strict, rules: [...new Set(r.rules)] })),
    falsePositives: fps.map((c) => ({ file: c, rules: byFile.get(c) })),
  };
  // Held out: the shop's documented vulnerability map (README table). The rules were never tuned on it.
  const readme = snap.files.find((f) => f.path === "README.md")?.content ?? "";
  const shop = await analyzeSnapshotForBenchmark(snap);
  const shopFiles = new Set(shop.findings.filter((f) => f.severity !== "info" && f.severity !== "low").map((f) => f.location));
  const mapRows = [...readme.matchAll(/^\|\s*(\d+\w?)\s*\|\s*([^|]+?)\s*\|[^|]*\|\s*([^|]+?)\s*\|/gm)]
    .map(([, id, name, where]) => ({ id: id!, name: name!.trim(), files: [...(where ?? "").matchAll(/`([^`]+\.(?:js|ts|ya?ml))`/g)].map((m) => m[1]!) }))
    .filter((r) => r.files.length > 0);
  const heldOut = mapRows.map((r) => ({ ...r, flaggedFile: r.files.some((f) => shopFiles.has(f)) }));
  result.heldOut = {
    source: `${REPO} README "Vulnerability map" (rows with a source file)`,
    note: "Loose measure: a row counts when FrankenStack reports a medium-or-higher finding in one of its listed files. It does not prove the finding is that exact bug.",
    flagged: heldOut.filter((r) => r.flaggedFile).length,
    total: heldOut.length,
    rows: heldOut,
  };
  fs.mkdirSync("benchmark", { recursive: true });
  fs.writeFileSync("benchmark/results.json", `${JSON.stringify(result, null, 2)}\n`);
  console.log(`FrankenStack  TP ${tp}/${rows.length}  FN ${rows.length - tp}  FP ${fps.length}  TPR ${score.tpr}  FPR ${score.fpr}`);
  console.log(`  strict (exact CWE)  TP ${strictTp}/${rows.length}`);
  for (const r of reference) console.log(`${r.tool.padEnd(13)} TP ${r.tp}/${r.tp + r.fn}  FN ${r.fn}  FP ${r.fp}  TPR ${r.tpr}  FPR ${r.fpr}`);
  for (const r of rows) console.log(`  ${r.strict ? "✓" : r.hit ? "~" : "✗"} ${r.file.padEnd(24)} ${r.cwe.padEnd(9)} ${[...new Set(r.rules)].join(", ")}`);
  for (const c of fps) console.log(`  FP ${c}: ${byFile.get(c)?.join(", ")}`);
  console.log(`Held-out shop code: ${heldOut.filter((r) => r.flaggedFile).length}/${heldOut.length} documented rows have a finding in their file`);
  for (const r of heldOut) console.log(`  ${r.flaggedFile ? "✓" : "✗"} ${r.id.padEnd(4)} ${r.name.slice(0, 44).padEnd(44)} ${r.files.join(", ")}`);
  fs.rmSync(tmp, { recursive: true, force: true });
}
main();
