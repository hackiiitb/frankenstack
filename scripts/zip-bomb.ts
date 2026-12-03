/** Zip-bomb regression test: an honest bomb and one whose headers lie must both stay cheap. */
import JSZip from "jszip";
import { loadFromBuffer } from "@/lib/analyzer/repoSource";

const MB = 1_000_000;

async function bomb(lie: boolean): Promise<Buffer> {
  const zip = new JSZip();
  const root = zip.folder("evil-main")!;
  root.file("package.json", '{"name":"evil"}');
  root.file("src/bomb.ts", "0".repeat(300 * MB));
  const buf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 9 } });
  if (!lie) return buf;
  const name = Buffer.from("evil-main/src/bomb.ts");
  for (const [sig, off, field] of [[0x04034b50, 30, 22], [0x02014b50, 46, 24]] as const) {
    const s = Buffer.alloc(4);
    s.writeUInt32LE(sig);
    for (let i = buf.indexOf(s); i >= 0; i = buf.indexOf(s, i + 4)) if (buf.subarray(i + off, i + off + name.length).equals(name)) buf.writeUInt32LE(100, i + field);
  }
  return buf;
}

async function check(lie: boolean) {
  const buf = await bomb(lie);
  global.gc?.();
  const before = process.memoryUsage().rss;
  const snap = await loadFromBuffer(buf, { owner: "evil", repo: "evil", ref: "HEAD" });
  const grew = (process.memoryUsage().rss - before) / MB;
  const ok = snap.files.length === 1 && snap.files[0]!.path === "package.json" && grew < 100;
  console.log(`${ok ? "PASS" : "FAIL"}  zip bomb (${lie ? "lying headers" : "honest headers"}): ${(buf.length / 1024).toFixed(0)} KB archive, kept ${snap.files.length} file, RSS +${grew.toFixed(0)} MB`);
  if (!ok) process.exitCode = 1;
}

check(false).then(() => check(true));
