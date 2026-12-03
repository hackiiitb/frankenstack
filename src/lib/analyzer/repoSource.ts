/** Downloads a GitHub repository as a zip and returns its text files, with hard limits. */
import JSZip from "jszip";
import { safeFetch } from "@/lib/analyzer/netguard";
import { AnalysisError } from "@/lib/analyzer/types";

export interface RepoRef {
  owner: string;
  repo: string;
  ref: string;
}

export interface RepoFile {
  path: string;
  content: string;
}

export interface RepoSnapshot {
  ref: RepoRef;
  files: RepoFile[];
  /** Every path in the archive, including skipped ones (for existence checks like `.env`). */
  allPaths: string[];
  skipped: number;
  truncated: boolean;
}

const NAME = /^[A-Za-z0-9_.-]{1,100}$/;

export function parseRepo(input: string): RepoRef {
  const s = input.trim().replace(/\.git$/, "").replace(/\/+$/, "");
  const m = /^(?:https?:\/\/(?:www\.)?github\.com\/)?([^/\s]+)\/([^/\s]+)(?:\/tree\/(.+))?$/i.exec(s);
  if (!m?.[1] || !m[2] || !NAME.test(m[1]) || !NAME.test(m[2])) throw new AnalysisError("Give a GitHub repo as owner/repo or https://github.com/owner/repo.");
  const ref = m[3] ?? "HEAD";
  if (!/^[A-Za-z0-9_.\/-]{1,200}$/.test(ref) || ref.includes("..")) throw new AnalysisError("Invalid branch or tag name.");
  return { owner: m[1], repo: m[2], ref };
}

const SKIP_DIR = /(^|\/)(node_modules|\.git|\.next|dist|build|out|coverage|vendor|\.turbo|\.vercel|\.venv|venv|__pycache__|target)\//;
const TEXT_EXT = /\.(m?[jt]sx?|cjs|json|ya?ml|toml|sql|prisma|tf|hcl|py|rb|go|rs|java|kt|php|cs|env|example|sample|md|html?|css|scss|vue|svelte|astro|sh|conf|ini|xml|graphql|gql|txt|lock)$|(^|\/)(Dockerfile|Procfile|Makefile|\.gitignore|\.dockerignore|\.env[^/]*|\.npmrc)$/i;
const MAX_ZIP = 40_000_000;
const MAX_FILE = 400_000;
const MAX_FILES = 3_000;
/** Total bytes we are willing to decompress, whatever the archive claims. Stops zip bombs. */
const MAX_UNCOMPRESSED_TOTAL = 80_000_000;

/**
 * Decompresses one entry as a stream and aborts past `max` bytes, so an entry
 * whose header understates its size still cannot exhaust memory.
 */
interface ZipStream {
  on(event: "data", cb: (chunk: Uint8Array) => void): ZipStream;
  on(event: "error", cb: (err: Error) => void): ZipStream;
  on(event: "end", cb: () => void): ZipStream;
  pause(): ZipStream;
  resume(): ZipStream;
}

function readCapped(entry: JSZip.JSZipObject, max: number): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let total = 0;
    let done = false;
    // internalStream exists at runtime in JSZip 3 but is missing from its type definitions.
    const stream = (entry as unknown as { internalStream(type: "uint8array"): ZipStream }).internalStream("uint8array");
    stream
      .on("data", (chunk: Uint8Array) => {
        if (done) return;
        total += chunk.length;
        if (total > max) {
          done = true;
          stream.pause();
          resolve(null);
          return;
        }
        chunks.push(chunk);
      })
      .on("error", (err: Error) => {
        if (!done) {
          done = true;
          reject(err);
        }
      })
      .on("end", () => {
        if (done) return;
        done = true;
        resolve(Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8"));
      })
      .resume();
  });
}

function declaredSize(entry: JSZip.JSZipObject): number {
  const size = (entry as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize;
  return typeof size === "number" ? size : Number.POSITIVE_INFINITY;
}

export async function loadRepo(input: string, token?: string): Promise<RepoSnapshot> {
  const ref = parseRepo(input);
  const url = token
    ? `https://api.github.com/repos/${ref.owner}/${ref.repo}/zipball/${encodeURIComponent(ref.ref)}`
    : `https://codeload.github.com/${ref.owner}/${ref.repo}/zip/${ref.ref.split("/").map(encodeURIComponent).join("/")}`;
  const headers: Record<string, string> = token ? { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" } : {};
  const res = await safeFetch(url, { headers, maxBytes: MAX_ZIP, timeoutMs: 30_000 });
  if (res.status === 404) throw new AnalysisError(`Repository ${ref.owner}/${ref.repo}@${ref.ref} not found. Private repos need a GitHub token.`, 404);
  if (res.status !== 200) throw new AnalysisError(`GitHub returned HTTP ${res.status} for ${ref.owner}/${ref.repo}.`, 502);
  if (res.truncated) throw new AnalysisError(`Repository archive is larger than ${MAX_ZIP / 1_000_000} MB.`, 413);

  return loadFromBuffer(res.body, ref);
}

/** Extracts analyzable text files from a GitHub zipball buffer, enforcing every size limit. */
export async function loadFromBuffer(body: Buffer, ref: RepoRef): Promise<RepoSnapshot> {
  const zip = await JSZip.loadAsync(body);
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  const strip = (p: string) => p.replace(/^[^/]+\//, "");
  const allPaths = entries.map((e) => strip(e.name));
  const files: RepoFile[] = [];
  let skipped = 0;
  let budget = MAX_UNCOMPRESSED_TOTAL;
  if (entries.length > 50_000) throw new AnalysisError("Repository archive has too many entries.", 413);
  for (const e of entries) {
    const path = strip(e.name);
    const size = declaredSize(e);
    // Check the declared size before decompressing anything: a 1 KB entry can inflate to gigabytes.
    if (SKIP_DIR.test(`/${path}`) || !TEXT_EXT.test(path) || files.length >= MAX_FILES || size > MAX_FILE || size > budget) {
      skipped++;
      continue;
    }
    const content = await readCapped(e, Math.min(MAX_FILE, budget));
    if (content === null || content.includes("\u0000")) {
      if (content === null) budget = Math.max(0, budget - MAX_FILE);
      skipped++;
      continue;
    }
    budget -= content.length;
    files.push({ path, content });
  }
  return { ref, files, allPaths, skipped, truncated: files.length >= MAX_FILES };
}

/** Reads a local checkout with the same filters and limits as a GitHub download (used by the CLI and Kiro hooks). */
export async function loadFromDirectory(root: string): Promise<RepoSnapshot> {
  const fs = await import("node:fs/promises");
  const nodePath = await import("node:path");
  const files: RepoFile[] = [];
  const allPaths: string[] = [];
  let skipped = 0;
  let budget = MAX_UNCOMPRESSED_TOTAL;
  async function walk(dir: string): Promise<void> {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const abs = nodePath.join(dir, entry.name);
      const rel = nodePath.relative(root, abs).split(nodePath.sep).join("/");
      if (entry.isDirectory()) {
        if (!SKIP_DIR.test(`/${rel}/`)) await walk(abs);
        continue;
      }
      if (!entry.isFile()) continue;
      allPaths.push(rel);
      const size = (await fs.stat(abs)).size;
      if (!TEXT_EXT.test(rel) || files.length >= MAX_FILES || size > MAX_FILE || size > budget) {
        skipped++;
        continue;
      }
      const content = await fs.readFile(abs, "utf8");
      if (content.includes("\u0000")) {
        skipped++;
        continue;
      }
      budget -= size;
      files.push({ path: rel, content });
    }
  }
  const tracked = await gitVisibleFiles(root);
  if (tracked) {
    // Inside a git checkout, analyze what git would commit: ignored files (.env.local, builds) are not in the repo.
    for (const rel of tracked) {
      const abs = nodePath.join(root, rel);
      allPaths.push(rel);
      if (SKIP_DIR.test(`/${rel}`) || !TEXT_EXT.test(rel) || files.length >= MAX_FILES) {
        skipped++;
        continue;
      }
      const stat = await fs.stat(abs).catch(() => null);
      if (!stat?.isFile() || stat.size > MAX_FILE || stat.size > budget) {
        skipped++;
        continue;
      }
      const content = await fs.readFile(abs, "utf8");
      if (content.includes("\u0000")) {
        skipped++;
        continue;
      }
      budget -= stat.size;
      files.push({ path: rel, content });
    }
  } else {
    await walk(root);
  }
  return { ref: { owner: "local", repo: nodePath.basename(root), ref: "working-tree" }, files, allPaths, skipped, truncated: files.length >= MAX_FILES };
}

/** Tracked plus untracked-but-not-ignored files, or null when `root` is not a git checkout. */
async function gitVisibleFiles(root: string): Promise<string[] | null> {
  const { execFile } = await import("node:child_process");
  return new Promise((resolve) => {
    execFile("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: root, maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
      if (err) return resolve(null);
      resolve(stdout.split("\u0000").filter(Boolean));
    });
  });
}
