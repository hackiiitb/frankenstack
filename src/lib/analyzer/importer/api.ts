/** Route files → ApiResources, with security flags taken from the analyzer's own findings. */
import type { ApiResource, EnvVar, HttpMethod } from "@/types/blueprint";
import type { Finding } from "@/lib/analyzer/types";
import type { RepoFile } from "@/lib/analyzer/repoSource";

const ROUTE_FILE = /(^|\/)app\/(.+?)\/route\.[mc]?[jt]sx?$|(^|\/)pages\/(api\/.+?)\.[jt]sx?$/;
const LLM = /from\s+['"](openai|@anthropic-ai\/sdk|ai|@ai-sdk\/[a-z-]+|langchain|@langchain\/[a-z-]+|@google\/generative-ai)['"]/;

/** `src/app/api/invoices/[id]/route.ts` → `/api/invoices`; route groups `(marketing)` are dropped. */
export function routePath(file: string): string | null {
  const m = ROUTE_FILE.exec(file);
  if (!m) return null;
  const raw = (m[2] ?? m[4] ?? "").split("/").filter((seg) => !/^\(.*\)$/.test(seg));
  while (raw.length && /^\[.*\]$/.test(raw[raw.length - 1]!)) raw.pop();
  if (m[4] && raw[raw.length - 1] === "index") raw.pop();
  return `/${raw.join("/")}`;
}

function methodsOf(f: RepoFile): HttpMethod[] {
  const found = new Set<HttpMethod>();
  for (const m of f.content.matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) found.add(m[1] === "PUT" ? "PATCH" : (m[1] as HttpMethod));
  for (const m of f.content.matchAll(/req\.method\s*===?\s*['"](GET|POST|PUT|PATCH|DELETE)['"]/g)) found.add(m[1] === "PUT" ? "PATCH" : (m[1] as HttpMethod));
  if (found.size === 0) found.add("GET");
  return (["GET", "POST", "PATCH", "DELETE"] as HttpMethod[]).filter((x) => found.has(x));
}

export function importRoutes(files: RepoFile[], findings: Finding[], roles: string[], tableNames: Set<string>): ApiResource[] {
  const flagged = (rule: string, path: string) => findings.some((f) => f.rule === rule && f.location === path);
  const repoNoLimit = findings.some((f) => f.rule === "api.no-rate-limit");
  const byPath = new Map<string, ApiResource>();
  for (const f of files) {
    const path = routePath(f.path);
    if (!path) continue;
    const segs = path.split("/").filter(Boolean);
    const leaf = segs[segs.length - 1] ?? "root";
    const entity = [leaf, leaf.replace(/-/g, "_")].find((n) => tableNames.has(n));
    const agent = LLM.test(f.content);
    const existing = byPath.get(path);
    const methods = methodsOf(f);
    if (existing) {
      existing.methods = (["GET", "POST", "PATCH", "DELETE"] as HttpMethod[]).filter((m) => existing.methods.includes(m) || methods.includes(m));
      existing.authMutations &&= !flagged("api.unauthenticated-mutation", f.path);
      existing.zodValidation &&= !flagged("api.unvalidated-body", f.path);
      continue;
    }
    byPath.set(path, {
      id: `${agent ? "agent" : "crud"}:${path}`,
      kind: agent ? "agent" : "crud",
      name: segs.slice(1).join("/") || leaf,
      ...(entity ? { entity } : {}),
      path,
      methods,
      publicRead: false,
      authMutations: !flagged("api.unauthenticated-mutation", f.path),
      zodValidation: !flagged("api.unvalidated-body", f.path),
      rateLimited: !repoNoLimit,
      readRoles: [...roles],
      writeRoles: [...roles],
      promptGuard: agent ? !flagged("llm.prompt-injection", f.path) : false,
      description: `Imported from ${f.path}`,
      sourceFile: f.path,
    });
  }
  // Express / Router definitions: app.post("/api/orders/:id", ...). Mount prefixes are not resolved.
  for (const f of files) {
    if (!/\.(m?[jt]s|cjs)$/.test(f.path) || /(^|\/)(test|tests|__tests__|sast)\//.test(f.path)) continue;
    for (const m of f.content.matchAll(/\b(?:app|router|api|r)\.(get|post|put|patch|delete)\(\s*["'`](\/[^"'`]*)["'`]/g)) {
      const verb = (m[1] === "put" ? "PATCH" : m[1]!.toUpperCase()) as HttpMethod;
      const path = m[2]!.replace(/\/:[^/]+/g, "").replace(/\/$/, "") || "/";
      const key = `express:${path}`;
      const existing = byPath.get(key);
      if (existing) {
        if (!existing.methods.includes(verb)) existing.methods = (["GET", "POST", "PATCH", "DELETE"] as HttpMethod[]).filter((x) => existing.methods.includes(x) || x === verb);
        continue;
      }
      const leaf = path.split("/").filter(Boolean).pop() ?? "root";
      const entity = [leaf, leaf.replace(/-/g, "_")].find((n) => tableNames.has(n));
      byPath.set(key, {
        id: `crud:${path}`, kind: LLM.test(f.content) ? "agent" : "crud", name: path.slice(1) || "root", ...(entity ? { entity } : {}), path, methods: [verb], publicRead: false,
        authMutations: !flagged("api.unauthenticated-mutation", f.path), zodValidation: !flagged("api.unvalidated-body", f.path), rateLimited: !repoNoLimit,
        readRoles: [...roles], writeRoles: [...roles], promptGuard: LLM.test(f.content) ? !flagged("llm.prompt-injection", f.path) : false,
        description: `Imported from ${f.path} (Express)`,
        sourceFile: f.path,
      });
      if (byPath.size > 120) break;
    }
  }
  return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
}

const SECRETISH = /(SECRET|TOKEN|PASSWORD|PASS|PRIVATE|_KEY$|API_KEY|DATABASE_URL|DSN|CREDENTIAL|WEBHOOK)/;

/** Keys only. Values are always replaced by placeholders so nothing secret is imported. */
export function importEnv(files: RepoFile[], findings: Finding[]): EnvVar[] {
  const src = files.find((f) => /(^|\/)\.env\.(example|sample|template|local\.example)$/i.test(f.path));
  if (!src) return [];
  const hardcoded = findings.filter((f) => f.rule.startsWith("secret.") || f.rule === "security.hardcoded-secret").map((f) => `${f.evidence ?? ""} ${f.title}`.toUpperCase()).join(" ");
  const out: EnvVar[] = [];
  for (const line of src.content.split("\n")) {
    const m = /^\s*(?:export\s+)?([A-Z][A-Z0-9_]{1,80})\s*=/.exec(line);
    if (!m || out.some((e) => e.key === m[1])) continue;
    const key = m[1]!;
    const secret = SECRETISH.test(key) && !key.startsWith("NEXT_PUBLIC_");
    out.push({ key, description: `Imported from ${src.path}`, secret, hardcoded: secret && hardcoded.includes(key), required: true, exampleValue: secret ? "<set in your secret manager>" : "<value>" });
  }
  return out.slice(0, 60);
}
