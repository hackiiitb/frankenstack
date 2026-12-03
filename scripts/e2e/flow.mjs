// End-to-end: InvoiceFlow from NO-GO to GO through every organ, then the zip.
import fs from "node:fs";
import JSZip from "jszip";
import { BASE, open, sleep } from "./harness.mjs";

const t = await open();
const { page, ok } = t;
const DL = "/tmp/frankenstack-e2e-downloads";
fs.rmSync(DL, { recursive: true, force: true });
fs.mkdirSync(DL, { recursive: true });
const cdp = await t.browser.target().createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL, browserContextId: t.ctx.id });

await page.goto(BASE, { waitUntil: "networkidle0" });
await sleep(800);
const s0 = await t.score();
ok("fresh sandbox: InvoiceFlow at NO-GO", (await t.has("InvoiceFlow")) && (await t.verdict()) === "NO-GO", `score ${s0}`);

await t.nav("Design Studio");
ok("design: contrast matrix + preview", (await t.has("WCAG 2.1 contrast matrix")) && (await t.has("Invoices")));
await t.click("button", "Auto-fix contrast"); await sleep(400);
const s1 = await t.score();
ok("design: auto-fix raises score", s1 > s0, `${s0} → ${s1}`);

await t.nav("API Architect");
ok("api: architecture flow renders", (await t.has("Architecture flow")) && (await t.has("Edge Middleware")));
await t.toggle("Enable Rate Limiting", true);
const s2 = await t.score();
ok("api: rate limiting raises score", s2 > s1, `${s1} → ${s2}`);
await t.click("tbody tr", "/api/payments"); await sleep(300);
ok("api: flagged code is highlighted", await t.has("unauthenticated mutation flagged"));
await t.toggle("Enable RBAC", true);

await t.nav("DB Time-Traveler");
await t.click("button", "Add NOT NULL column without default"); await sleep(300);
ok("db: dry-run flags downtime + safe rewrite", (await t.has("Downtime Risk")) && (await t.has("NOT VALID")));
const s3a = await t.score();
for (let i = 0; i < 5; i++) if (!(await t.click('[role=radiogroup] button[aria-checked="false"]', "Zero-downtime"))) break;
const s3b = await t.score();
ok("db: zero-downtime strategy raises score", s3b > s3a, `${s3a} → ${s3b}`);

await t.nav("Security Immune");
const f0 = Number((await t.text()).match(/Auto-Patch All \((\d+)\)/)?.[1] ?? 0);
ok("security: 8 checks listed with open findings", f0 > 0 && (await t.has("Missing PostgreSQL RLS")), `${f0} findings`);
await t.click("button", "Preview diff");
ok("security: diff preview shows +/− counts", /\+\d+\s*−\d+/.test(await t.text()));
const sp0 = await t.score();
await t.click("button", "Auto-Patch", true);
const f1 = Number((await t.text()).match(/Auto-Patch All \((\d+)\)/)?.[1] ?? 0);
ok("security: one Auto-Patch closes one finding", f1 === f0 - 1 && (await t.score()) > sp0, `${f0} → ${f1}`);
await t.click("button", "Auto-Patch All");
ok("security: Auto-Patch All clears findings", await t.has("Immune system clear"));

await t.click("button", "Verify Chain"); await sleep(500);
ok("audit: chain verifies", await t.has("Chain intact"));
await t.click("button", "Simulate Tamper"); await sleep(300);
const tampered = Number((await t.text()).match(/Restore #(\d+)/)?.[1] ?? -1);
await t.click("button", "Verify Chain"); await sleep(500);
const caught = Number((await t.text()).match(/Tampering detected at entry #(\d+)/)?.[1] ?? -2);
ok("audit: tamper caught at the exact entry", tampered >= 0 && caught === tampered, `#${tampered} → #${caught}`);
await t.click("button", `Restore #${tampered}`);
await t.click("button", "Verify Chain"); await sleep(500);
ok("audit: restored chain verifies", await t.has("Chain intact"));

await t.nav("DevOps & FinOps");
ok("devops: brief + FinOps render", (await t.has("Go / No-Go risk brief")) && (await t.has("FinOps cost estimator")));
for (const l of ["Budget alarm", "Idle-resource guard", "Non-root runtime user", "Typecheck", "Tests", "Security check"]) await t.toggle(l, true);
ok("devops: reaches GO", (await t.verdict()) === "GO", `score ${await t.score()}`);
ok("GO crossing plays the alive moment once", await t.has("It's alive."));
await page.screenshot({ path: "/tmp/frankenstack-shots/alive.png" });
await sleep(3600);
ok("alive moment rests afterwards", !(await t.has("It's alive.")));
ok("devops: idle guard shows savings", /guard saves\s*\$[1-9]/i.test(await t.text()));

await t.click("button", "Download production starter"); await sleep(2500);
const zipName = fs.readdirSync(DL).find((f) => f.endsWith(".zip"));
ok("export: zip downloaded", zipName === "invoiceflow-production-starter.zip", zipName ?? "none");
if (zipName) {
  const zip = await JSZip.loadAsync(fs.readFileSync(`${DL}/${zipName}`));
  const names = Object.keys(zip.files).map((n) => n.replace(/^[^/]+\//, ""));
  const need = ["README.md", ".kiro/specs/architecture.md", "Dockerfile", ".github/workflows/ci.yml", "terraform/main.tf", "src/middleware.ts", "tailwind.config.ts"];
  ok("export: zip has required files", need.every((n) => names.includes(n)), `${names.length} entries`);
}

await page.reload({ waitUntil: "networkidle0" }); await sleep(900);
ok("persistence: GO survives reload", (await t.verdict()) === "GO");

for (const preset of ["CareVault", "SupportPilot"]) {
  await t.nav("Idea Workbench");
  await t.click("button", `Load ${preset}`); await sleep(500);
  await t.nav("Security Immune");
  await t.click("button", "Auto-Patch All"); await sleep(400);
  ok(`${preset}: loads and patches clean`, await t.has("Immune system clear"));
}

await t.nav("Idea Workbench");
const ta = await page.$("textarea");
await ta.click({ count: 3 }); await page.keyboard.press("Backspace");
await ta.type("Course marketplace where instructors sell lessons to students");
await t.click("button", "Stitch Blueprint"); await sleep(800);
ok("workbench: stitch builds a new blueprint", (await t.has("courses")) && (await t.has("enrollments")));

await t.click("header button", "Reset Sandbox");
await t.click("[role=dialog] button", "Reset", true); await sleep(800);
ok("reset: back to InvoiceFlow NO-GO", (await t.verdict()) === "NO-GO" && (await t.has("InvoiceFlow")));

await page.setViewport({ width: 390, height: 844 }); await sleep(300);
ok("mobile: no horizontal overflow", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
await t.done();
