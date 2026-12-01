/** Writes generated starter projects to disk so they can be installed and built for real. */
import fs from "node:fs";
import path from "node:path";
import { PRESETS, buildPreset } from "@/data/presets";
import { synthesizeBlueprint } from "@/lib/engines/synthesizer";
import { applyAllSecurityPatches } from "@/lib/engines/securityEngine";
import { generateProjectFiles } from "@/lib/fileTree";
import type { ProjectBlueprint } from "@/types/blueprint";

const out = process.argv[2] ?? "/tmp/fs-starters";
const targets: Array<[string, ProjectBlueprint]> = [
  ...PRESETS.map((p) => [`${p.id}-flawed`, buildPreset(p.id)] as [string, ProjectBlueprint]),
  ...PRESETS.map((p) => [`${p.id}-patched`, applyAllSecurityPatches(buildPreset(p.id)).blueprint] as [string, ProjectBlueprint]),
  ["supabase-vercel", synthesizeBlueprint({ prompt: "AI copilot for dog grooming salons with bookings", stack: { framework: "nextjs", database: "supabase", docker: false, aws: false } })],
];
for (const [name, bp] of targets) {
  const dir = path.join(out, name);
  fs.rmSync(dir, { recursive: true, force: true });
  for (const f of generateProjectFiles(bp)) {
    const p = path.join(dir, f.path);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, f.content);
  }
  console.log(name, generateProjectFiles(bp).length, "files");
}
