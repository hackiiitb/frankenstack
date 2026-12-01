import JSZip from "jszip";
import { PRESETS, buildPreset } from "@/data/presets";
import { synthesizeBlueprint, DEFAULT_STACK, parseSynthesisHints } from "@/lib/engines/synthesizer";
import { scanBlueprint, applyAllSecurityPatches } from "@/lib/engines/securityEngine";
import { computeReadiness } from "@/lib/engines/readiness";
import { summarizePendingMigrations, applyMigrationToSchema } from "@/lib/engines/migrationSimulator";
import { estimateCosts } from "@/lib/engines/finops";
import { contrastRatio, autoFixContrast, evaluateDesignContrast } from "@/lib/engines/wcag";
import { appendAuditEntry, verifyChain, simulateTamper } from "@/lib/engines/auditChain";
import { generateProjectFiles } from "@/lib/fileTree";
import { buildProjectZip } from "@/lib/zipExporter";
import type { ProjectBlueprint } from "@/types/blueprint";

function assert(cond: unknown, msg: string): void {
  if (!cond) { console.error("FAIL:", msg); process.exit(1); }
}

function fixEverything(bp: ProjectBlueprint): ProjectBlueprint {
  let next = applyAllSecurityPatches(bp).blueprint;
  next = { ...next, design: autoFixContrast(next.design) };
  next = { ...next, migrations: next.migrations.map((m) => ({ ...m, strategy: "zero-downtime" as const })) };
  next = { ...next, api: { ...next.api, settings: { ...next.api.settings, rbac: true } } };
  next = { ...next, devops: { ...next.devops, dockerNonRoot: true, budgetAlarm: true, idleAutoStop: true, ci: { lint: true, typecheck: true, test: true, securityScan: true } } };
  return next;
}

async function main() {
  // WCAG reference values
  assert(Math.abs(contrastRatio("#000000", "#ffffff") - 21) < 0.01, "black/white = 21");
  assert(Math.abs(contrastRatio("#767676", "#ffffff") - 4.54) < 0.01, "#767676 on white = 4.54");

  // Determinism
  const a = synthesizeBlueprint({ prompt: "Multi-tenant B2B invoice tracker", stack: DEFAULT_STACK, now: "2025-01-01T00:00:00Z" });
  const b = synthesizeBlueprint({ prompt: "Multi-tenant B2B invoice tracker", stack: DEFAULT_STACK, now: "2025-01-01T00:00:00Z" });
  assert(JSON.stringify(a) === JSON.stringify(b), "synthesizer is deterministic");
  console.log(`synth: ${a.name} | tables=${a.tables.map((t) => t.name).join(",")} | score=${computeReadiness(a).overall}`);

  const generic = synthesizeBlueprint({ prompt: "AI copilot for dog grooming salons", stack: { ...DEFAULT_STACK, database: "supabase", aws: false }, now: "2025-01-01T00:00:00Z" });
  console.log(`synth: ${generic.name} | tables=${generic.tables.map((t) => t.name).join(",")} | ai=${generic.ai.enabled} | files=${generateProjectFiles(generic).length}`);
  assert(parseSynthesisHints({ entities: [{ name: "Pet Profiles; DROP TABLE x", fields: [{ name: "breed", type: "evil" }] }] })?.entities?.[0]?.name === "pet_profiles_drop_table_x", "hints sanitized");

  for (const meta of PRESETS) {
    const bp = buildPreset(meta.id, "2025-02-01T00:00:00Z");
    const before = computeReadiness(bp);
    const scan = scanBlueprint(bp);
    const pending = summarizePendingMigrations(bp);
    const fixed = fixEverything(bp);
    const after = computeReadiness(fixed);
    const afterScan = scanBlueprint(fixed);
    const cost = estimateCosts(fixed);
    console.log(`\n== ${meta.name}`);
    console.log(`  before: ${before.overall} ${before.verdict} | findings=${scan.findings.length} (${JSON.stringify(scan.counts)}) | migrations: ${pending.simulations.map((s) => `${s.kind}=${s.naiveRisk}`).join(", ")}`);
    console.log(`  categories before: ${before.categories.map((c) => `${c.key}=${c.score}`).join(" ")}`);
    console.log(`  a11y fails before: ${evaluateDesignContrast(bp.design).filter((c) => !c.passed).map((c) => `${c.id}(${c.ratio})`).join(", ") || "none"}`);
    console.log(`  after:  ${after.overall} ${after.verdict} | findings=${afterScan.findings.length} | ${after.categories.map((c) => `${c.key}=${c.score}`).join(" ")}`);
    console.log(`  cost: $${cost.totalMonthly}/mo (prod $${cost.productionMonthly}, idle savings $${cost.idleSavingsMonthly}) budget $${cost.budgetUsd}`);
    assert(before.verdict === "no-go", `${meta.name} starts no-go`);
    assert(afterScan.findings.length === 0, `${meta.name} all findings patched`);
    assert(after.overall > before.overall + 20, `${meta.name} score jumps`);

    // Applying migrations mutates schema
    const m = bp.migrations[0];
    if (m) {
      const tables = applyMigrationToSchema(bp.tables, m);
      assert(JSON.stringify(tables) !== JSON.stringify(bp.tables), "migration changes schema");
    }

    // Zip
    const zip = await buildProjectZip(fixed);
    const read = await JSZip.loadAsync(await zip.blob.arrayBuffer());
    const names = Object.keys(read.files).filter((n) => !read.files[n]?.dir);
    const required = ["README.md", ".kiro/specs/architecture.md", "Dockerfile", ".github/workflows/ci.yml", "terraform/main.tf", "tailwind.config.ts", "src/middleware.ts"];
    for (const r of required) assert(names.some((n) => n.endsWith(`/${r}`)), `zip contains ${r}`);
    assert(names.some((n) => n.includes("_rls_policies.sql")), "zip contains RLS sql");
    console.log(`  zip: ${zip.fileName} ${names.length} files ${zip.bytes} bytes`);
  }

  // Audit chain
  let chain = await Promise.resolve([] as Awaited<ReturnType<typeof appendAuditEntry>>);
  const bp = buildPreset("invoiceflow");
  for (let i = 0; i < 5; i++) chain = await appendAuditEntry(chain, { category: "security", action: `patch ${i}`, detail: `detail ${i}` }, bp);
  assert((await verifyChain(chain)).valid, "chain valid");
  const tampered = simulateTamper(chain);
  const v = await verifyChain(tampered.chain);
  assert(!v.valid && v.brokenIndex === tampered.tamperedIndex, "tamper detected at exact index");
  console.log(`\naudit: 5 entries valid; tamper at #${tampered.tamperedIndex} detected at #${v.brokenIndex}`);
  console.log("\nALL SMOKE CHECKS PASSED");
}

main().catch((e) => { console.error(e); process.exit(1); });
