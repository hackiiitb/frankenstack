// Records the < 3 minute demo: a real browser drives the app while captions narrate.
//   E2E_URL=https://frankenstack-phi.vercel.app/ node scripts/e2e/demo-video.mjs
// Needs ffmpeg on PATH. Output: demo/frankenstack-demo.webm (+ .mp4)
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { BASE, open, sleep } from "./harness.mjs";

fs.mkdirSync("demo", { recursive: true });
const t = await open();
const { page } = t;
await page.setViewport({ width: 1280, height: 720 });
await page.goto(BASE, { waitUntil: "networkidle0" });
await sleep(600);

async function caption(text, ms = 3200) {
  await page.evaluate((txt) => {
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      Object.assign(el.style, {
        position: "fixed", left: "50%", bottom: "28px", transform: "translateX(-50%)", zIndex: "9999",
        maxWidth: "980px", padding: "12px 20px", borderRadius: "10px", background: "rgba(17,15,13,0.94)",
        border: "1px solid #e8925a", color: "#fdf3ea", font: "500 21px/1.4 'Instrument Sans Variable', system-ui, sans-serif",
        boxShadow: "0 12px 32px -8px rgba(0,0,0,0.7)", textAlign: "center", pointerEvents: "none", transition: "opacity 200ms",
      });
      document.body.appendChild(el);
    }
    el.style.opacity = txt ? "1" : "0";
    el.textContent = txt;
  }, text);
  await sleep(ms);
}

async function card(title, sub, ms = 3600) {
  await page.evaluate((title, sub) => {
    const el = document.createElement("div");
    el.id = "demo-card";
    Object.assign(el.style, { position: "fixed", inset: "0", zIndex: "10000", background: "#110f0d", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "14px", color: "#eee7dc", font: "600 52px/1.15 'Instrument Sans Variable', system-ui, sans-serif", textAlign: "center", padding: "40px" });
    el.innerHTML = "";
    const h = document.createElement("div");
    h.textContent = title;
    const p = document.createElement("div");
    p.textContent = sub;
    Object.assign(p.style, { font: "400 24px/1.5 'Instrument Sans Variable', system-ui, sans-serif", color: "#b3a797", maxWidth: "900px" });
    const stitch = document.createElement("div");
    Object.assign(stitch.style, { width: "240px", height: "2px", backgroundImage: "repeating-linear-gradient(90deg,#e8925a 0 8px,transparent 8px 16px)" });
    el.append(h, stitch, p);
    document.body.appendChild(el);
  }, title, sub);
  await sleep(ms);
  await page.evaluate(() => document.getElementById("demo-card")?.remove());
}

const scroll = (y) => page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), y).then(() => sleep(900));

// Fresh sandbox so the story always starts at NO-GO.
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: "networkidle0" });
await sleep(800);

const recorder = await page.screencast({ path: "demo/frankenstack-demo.webm" });

await card("FrankenStack", "Five developer tools stitched onto one living blueprint, plus an analyzer your AI agent can call over MCP.", 4200);
await caption("Small teams ship SaaS without a security or platform engineer. The gaps show up after launch.", 3800);
await caption("This is InvoiceFlow, a B2B billing app. Readiness 34 of 100: NO-GO.", 3600);
await scroll(520);
await caption("Every organ reads and writes the same blueprint. Fix something in one, and every score reacts.", 3800);
await scroll(0);

await t.nav("Security Immune");
await caption("Eight deterministic checks. Each finding names the exact file or table, the risk, and the fix.", 3800);
await t.click("button", "Preview diff");
await page.evaluate(() => {
  const diff = [...document.querySelectorAll("pre")].find((p) => /^\s*[+−]/m.test(p.innerText));
  diff?.scrollIntoView({ behavior: "smooth", block: "center" });
});
await sleep(900);
await caption("Preview diff shows the code the patch will change, regenerated from the patched blueprint.", 3800);
await scroll(0);
await t.click("button", "Auto-Patch All");
await caption("Auto-Patch All. Security jumps, and the sidebar flashes every organ the fix reached.", 4200);

await scroll(1400);
await t.click("button", "Verify Chain");
await caption("Every change is SHA-256 chained. Verify Chain recomputes all of them.", 3200);
await t.click("button", "Simulate Tamper");
await t.click("button", "Verify Chain");
await caption("Someone edits one old entry. Verification points to the exact record that was changed.", 4200);
const restore = await page.$$("button");
for (const b of restore) if (((await b.evaluate((e) => e.textContent)) ?? "").startsWith("Restore #")) { await b.click(); break; }
await scroll(0);

await t.nav("DB Time-Traveler");
await scroll(900);
await t.click("button", "Add NOT NULL column without default");
await caption("Migration dry-run against a simulated 2.4 M-row production table: this would fail mid-deploy.", 4200);
await scroll(1500);
await caption("It writes the zero-downtime version: nullable column, batched backfill, NOT VALID, then VALIDATE.", 4200);
for (let i = 0; i < 4; i++) if (!(await t.click('[role=radiogroup] button[aria-checked="false"]', "Zero-downtime"))) break;
await scroll(0);

await t.nav("Design Studio");
await t.click("button", "Auto-fix contrast");
await caption("Design Studio runs real WCAG 2.1 contrast math and fixes failing pairs in one click.", 3600);
await t.nav("API Architect");
await t.toggle("Enable RBAC", true);
await caption("API Architect regenerates typed routes, Zod schemas and middleware as you flip each switch.", 3600);

await t.nav("DevOps & FinOps");
for (const l of ["Budget alarm", "Idle-resource guard", "Non-root runtime user", "Typecheck", "Tests", "Security check"]) await t.toggle(l, true);
await scroll(0);
await caption("Budget alarm, idle guard, CI checks. The last blocker clears. It's alive: GO, 100 of 100.", 4400);
await scroll(700);
await caption("The FinOps guard stops idle staging off-hours and shows the money it saves.", 3600);
await scroll(0);
await caption("Export downloads a real Next.js starter. All seven stack variants build, lint and pass tests.", 4000);

await card("Already built your app?", "Point FrankenStack at the GitHub repo or the live URL.", 3200);
await t.nav("Analyze existing app");
const [repoInput] = await page.$$("input:not([type=password]):not([type=checkbox])");
await repoInput.type("cr0hn/vulnerable-node", { delay: 40 });
await caption("A real open-source shop, vulnerable on purpose: Express, Postgres and Mongo.", 2800);
await t.click("button", "Analyze app");
for (let i = 0; i < 90 && !(await t.has("Open in the organs")); i++) await sleep(500);
await page.evaluate(() => [...document.querySelectorAll("section")].find((el) => el.textContent?.includes("Open in the organs"))?.scrollIntoView({ behavior: "smooth", block: "center" }));
await sleep(900);
await caption("Findings with file and line. Then the stitch: open the real app in all five organs.", 4000);
await t.click("button", "Open in the organs");
await sleep(800);
await t.nav("DB Time-Traveler");
await caption("Its six real tables, rebuilt from its SQL. Every one has row-level security off.", 3800);
await t.nav("Security Immune");
await t.click("button", "Auto-Patch All");
await caption("Auto-Patch on the real schema: 58 to 90. Same organs, your app.", 3600);

await page.goto("https://github.com/hackiiitb/frankenstack/pull/1", { waitUntil: "networkidle2" });
await page.evaluate(() => [...document.querySelectorAll(".comment-body, .markdown-body")].find((el) => el.textContent?.includes("FrankenStack review"))?.scrollIntoView({ block: "start" }));
await sleep(800);
await caption("On every pull request: one GitHub Action line. It comments the bugs with line links and fails the check.", 5000);
await page.goto(BASE + "#analyze", { waitUntil: "networkidle0" });
await sleep(600);

await page.evaluate(() => [...document.querySelectorAll("section")].find((el) => el.textContent?.includes("Connect your AI agent"))?.scrollIntoView({ behavior: "smooth", block: "center" }));
await sleep(900);
await caption("Or as an MCP server: add one URL to Kiro, Claude Code or Cursor, and your agent works the list.", 4400);
await page.evaluate(() => [...document.querySelectorAll("section")].find((el) => el.textContent?.includes("How accurate is it?"))?.scrollIntoView({ behavior: "smooth", block: "center" }));
await sleep(900);
await caption("Measured on a public ground truth: 12 of 12 seeded bugs, 0 false alarms. semgrep finds 10, njsscan 6.", 4800);
await caption("Built in Kiro: specs before code, scoped steering, and hooks that make the agent pass FrankenStack before it can push.", 5200);
await card("FrankenStack", "frankenstack-phi.vercel.app  ·  github.com/hackiiitb/frankenstack  ·  #KiroweenHackathon26", 4500);
await caption("", 200);

await recorder.stop();
await t.done();
const webm = "demo/frankenstack-demo.webm";
const secs = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", webm]).toString().trim());
console.log(`recorded ${webm}: ${secs.toFixed(1)} s`);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", "demo/frankenstack-demo.mp4"]);
console.log("wrote demo/frankenstack-demo.mp4");
