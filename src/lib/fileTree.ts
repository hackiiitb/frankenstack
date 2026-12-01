/**
 * Single source for every generated file. Organ code panels and the zip
 * exporter both read from here, so what users inspect is exactly what ships.
 */
import type { FileOrgan, GeneratedFile, ProjectBlueprint } from "@/types/blueprint";
import { cssVariables, tailwindConfig, tokensJson } from "@/lib/generators/designCode";
import { apiFiles } from "@/lib/generators/apiCode";
import { sqlFiles } from "@/lib/generators/sqlCode";
import { devopsFiles } from "@/lib/generators/devopsCode";
import { docsFiles } from "@/lib/generators/docsCode";
import { computeReadiness } from "@/lib/engines/readiness";
import { scanBlueprint } from "@/lib/engines/securityEngine";
import { estimateCosts } from "@/lib/engines/finops";

export function designFiles(bp: ProjectBlueprint): GeneratedFile[] {
  return [
    { path: "tailwind.config.ts", content: tailwindConfig(bp), language: "ts", organ: "design" },
    { path: "src/app/globals.css", content: cssVariables(bp), language: "css", organ: "design" },
    { path: "design/tokens.json", content: tokensJson(bp), language: "json", organ: "design" },
  ];
}

export function generateProjectFiles(bp: ProjectBlueprint): GeneratedFile[] {
  const ctx = { readiness: computeReadiness(bp), security: scanBlueprint(bp), cost: estimateCosts(bp) };
  const all = [...designFiles(bp), ...apiFiles(bp), ...sqlFiles(bp), ...devopsFiles(bp), ...docsFiles(bp, ctx)];
  // Later entries win on path collisions; keep output order stable by path.
  const byPath = new Map<string, GeneratedFile>();
  for (const f of all) byPath.set(f.path, f);
  return Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
}

export function filesForOrgan(bp: ProjectBlueprint, organ: FileOrgan): GeneratedFile[] {
  return generateProjectFiles(bp).filter((f) => f.organ === organ);
}

export function findFile(files: GeneratedFile[], path: string): GeneratedFile | undefined {
  return files.find((f) => f.path === path);
}
