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

  const zip = await JSZip.loadAsync(res.body);
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  const strip = (p: string) => p.replace(/^[^/]+\//, "");
  const allPaths = entries.map((e) => strip(e.name));
  const files: RepoFile[] = [];
  let skipped = 0;
  for (const e of entries) {
    const path = strip(e.name);
    if (SKIP_DIR.test(`/${path}`) || !TEXT_EXT.test(path) || files.length >= MAX_FILES) {
      skipped++;
      continue;
    }
    const content = await e.async("string");
    if (content.length > MAX_FILE || content.includes("\u0000")) {
      skipped++;
      continue;
    }
    files.push({ path, content });
  }
  return { ref, files, allPaths, skipped, truncated: files.length >= MAX_FILES };
}
