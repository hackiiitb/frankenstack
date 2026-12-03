/** Imports real repositories and prints what each organ would see (task 5.2). */
import { analyzeAndImport } from "@/lib/analyzer";
import { computeReadiness } from "@/lib/engines/readiness";
import { scanBlueprint } from "@/lib/engines/securityEngine";

const repos = process.argv.slice(2).length ? process.argv.slice(2) : ["vercel/nextjs-subscription-payments", "cr0hn/vulnerable-node"];
(async () => {
  for (const repo of repos) {
    const { blueprint: bp } = await analyzeAndImport(repo, { checkDependencies: false });
    const r = computeReadiness(bp);
    const sec = scanBlueprint(bp);
    console.log(`== ${repo}: ${bp.importSummary?.tables} tables, ${bp.importSummary?.routes} routes, ${bp.importSummary?.envVars} env vars → readiness ${r.overall} ${r.verdict}`);
    console.log(`   RLS: ${bp.tables.map((t) => `${t.name}=${t.rlsEnabled ? "on" : "OFF"}`).join(" ")}`);
    console.log(`   routes: ${bp.api.resources.map((x) => `${x.path}[${x.methods.join("/")}]${x.authMutations ? "" : "!auth"}`).join(" ")}`);
    console.log(`   organ findings: ${sec.findings.length} (${Object.entries(sec.counts).map(([k, v]) => `${k} ${v}`).join(", ")}) · ${r.categories.map((c) => `${c.key}=${c.score}`).join(" ")}`);
    for (const s of bp.importSummary?.skipped ?? []) console.log(`   skipped: ${s}`);
  }
})();
