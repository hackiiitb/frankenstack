import ts from "typescript";
import { PRESETS, buildPreset } from "@/data/presets";
import { synthesizeBlueprint } from "@/lib/engines/synthesizer";
import { generateProjectFiles } from "@/lib/fileTree";

const bps = [
  ...PRESETS.map((p) => buildPreset(p.id)),
  synthesizeBlueprint({ prompt: "AI copilot for dog grooming salons", stack: { framework: "nextjs", database: "supabase", docker: false, aws: false } }),
  synthesizeBlueprint({ prompt: "Fleet logistics shipment tracker", stack: { framework: "nextjs", database: "postgresql", docker: true, aws: true } }),
];
let checked = 0, errors = 0;
for (const bp of bps) {
  console.log(`${bp.name}: ${bp.tables.filter((t) => !t.system).map((t) => t.name).join(",")}`);
  for (const f of generateProjectFiles(bp)) {
    if (f.language === "json") { try { JSON.parse(f.content); } catch (e) { errors++; console.log("JSON", bp.name, f.path, e); } checked++; continue; }
    if (!/\.(ts|tsx|mjs)$/.test(f.path)) continue;
    const out = ts.transpileModule(f.content, { reportDiagnostics: true, fileName: f.path, compilerOptions: { jsx: ts.JsxEmit.Preserve, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
    checked++;
    for (const d of out.diagnostics ?? []) { errors++; console.log("TS", bp.name, f.path, ts.flattenDiagnosticMessageText(d.messageText, "\n")); }
  }
}
console.log(`checked ${checked} files, ${errors} syntax errors`);
process.exit(errors ? 1 : 0);
