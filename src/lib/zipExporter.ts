/**
 * Builds `<slug>-production-starter.zip` from the live blueprint with JSZip.
 * `buildProjectZip` works anywhere; `downloadProjectZip` needs a browser.
 */
import JSZip from "jszip";
import type { GeneratedFile, ProjectBlueprint } from "@/types/blueprint";
import { generateProjectFiles } from "@/lib/fileTree";
import { stableStringify } from "@/lib/utils";

export interface ZipBuildResult {
  blob: Blob;
  fileName: string;
  files: GeneratedFile[];
  bytes: number;
}

export function zipFileName(bp: ProjectBlueprint): string {
  return `${bp.slug}-production-starter.zip`;
}

export async function buildProjectZip(bp: ProjectBlueprint): Promise<ZipBuildResult> {
  const files = generateProjectFiles(bp);
  const zip = new JSZip();
  const root = zip.folder(`${bp.slug}-production-starter`);
  if (!root) throw new Error("Could not create zip root folder");

  // A fixed date keeps archives byte-identical for identical blueprints.
  const date = new Date(bp.updatedAt);
  for (const f of files) {
    root.file(f.path, f.content, { date, createFolders: true });
  }
  root.file(".frankenstack/blueprint.json", `${JSON.stringify(JSON.parse(stableStringify(bp)), null, 2)}\n`, { date });

  const blob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
    mimeType: "application/zip",
  });
  return { blob, fileName: zipFileName(bp), files, bytes: blob.size };
}

export async function downloadProjectZip(bp: ProjectBlueprint): Promise<ZipBuildResult> {
  if (typeof document === "undefined") throw new Error("downloadProjectZip must run in the browser");
  const result = await buildProjectZip(bp);
  const url = URL.createObjectURL(result.blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = result.fileName;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return result;
}
