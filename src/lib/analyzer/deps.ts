/** Known-vulnerability check for npm dependencies via the public OSV.dev API (no key needed). */
import { safeFetch } from "@/lib/analyzer/netguard";
import type { Finding } from "@/lib/analyzer/types";
import type { Ctx } from "@/lib/analyzer/repoRules";

interface Pkg { name: string; version: string; direct: boolean }

export function collectPackages(ctx: Ctx): { packages: Pkg[]; source: string } {
  const direct = new Set(Object.keys(ctx.deps));
  const lock = ctx.snap.files.find((f) => f.path === "package-lock.json");
  if (lock) {
    try {
      const j = JSON.parse(lock.content) as { packages?: Record<string, { version?: string; dev?: boolean }> };
      const out = new Map<string, Pkg>();
      for (const [path, info] of Object.entries(j.packages ?? {})) {
        if (!path || !info.version) continue;
        const name = path.replace(/^.*node_modules\//, "");
        out.set(`${name}@${info.version}`, { name, version: info.version, direct: direct.has(name) && !path.includes("node_modules/", path.indexOf("node_modules/") + 1) });
      }
      if (out.size) return { packages: [...out.values()].slice(0, 3000), source: "package-lock.json" };
    } catch {
      // Fall back to package.json ranges.
    }
  }
  const packages = Object.entries(ctx.deps)
    .map(([name, range]) => ({ name, version: (/(\d+\.\d+\.\d+[^\s]*)/.exec(range)?.[1] ?? ""), direct: true }))
    .filter((p) => p.version);
  return { packages, source: "package.json (lower bound of each range)" };
}

export async function ruleDependencies(ctx: Ctx): Promise<{ findings: Finding[]; checked: number; note?: string }> {
  const { packages, source } = collectPackages(ctx);
  if (packages.length === 0) return { findings: [], checked: 0 };
  const hits: Array<{ pkg: Pkg; ids: string[] }> = [];
  try {
    for (let i = 0; i < packages.length; i += 1000) {
      const batch = packages.slice(i, i + 1000);
      const res = await safeFetch("https://api.osv.dev/v1/querybatch", {
        method: "POST", headers: { "content-type": "application/json" }, timeoutMs: 20_000, maxBytes: 8_000_000,
        body: JSON.stringify({ queries: batch.map((p) => ({ package: { name: p.name, ecosystem: "npm" }, version: p.version })) }),
      });
      const data = JSON.parse(res.body.toString("utf8")) as { results?: Array<{ vulns?: Array<{ id: string }> }> };
      (data.results ?? []).forEach((r, idx) => {
        const pkg = batch[idx];
        if (pkg && r.vulns?.length) hits.push({ pkg, ids: r.vulns.map((v) => v.id) });
      });
    }
  } catch (e) {
    return { findings: [], checked: 0, note: `Dependency check skipped: OSV.dev unreachable (${e instanceof Error ? e.message : "error"}).` };
  }
  hits.sort((a, b) => Number(b.pkg.direct) - Number(a.pkg.direct) || b.ids.length - a.ids.length);
  const findings: Finding[] = hits.slice(0, 40).map(({ pkg, ids }) => ({
    rule: "deps.known-vulnerability", severity: pkg.direct ? "high" : "medium", category: "dependencies", confidence: source.startsWith("package-lock") ? "high" : "medium",
    title: `${pkg.name}@${pkg.version} has ${ids.length} known vulnerabilit${ids.length === 1 ? "y" : "ies"}`,
    location: source.split(" ")[0] ?? "package.json", evidence: ids.slice(0, 5).join(", ") + (ids.length > 5 ? ` +${ids.length - 5} more` : ""),
    explanation: `${pkg.direct ? "Direct" : "Transitive"} dependency listed in the OSV database. See https://osv.dev/vulnerability/${ids[0]} for affected and fixed versions.`,
    fix: pkg.direct ? `Upgrade ${pkg.name} to a fixed version (npm install ${pkg.name}@latest, then re-run tests).` : `Run \`npm audit fix\` or add an override for ${pkg.name} in package.json.`,
    reference: ids[0],
  }));
  if (hits.length > 40) findings.push({ rule: "deps.more", severity: "info", category: "dependencies", confidence: "high", title: `${hits.length - 40} more vulnerable packages`, location: "package-lock.json", explanation: "Only the first 40 are listed.", fix: "Run `npm audit` locally for the full list." });
  return { findings, checked: packages.length };
}
