// The "Analyze existing app" view: runs a real repo + site analysis through the UI.
import { BASE, open, sleep } from "./harness.mjs";
const t = await open();
await t.page.goto(`${BASE}#analyze`, { waitUntil: "networkidle0" }); await sleep(600);
t.ok("analyze view renders with MCP snippet", (await t.has("Connect your AI agent")) && (await t.has("/api/mcp")));
const [repoInput, urlInput] = await t.page.$$("input:not([type=password]):not([type=checkbox])");
await repoInput.type("OWASP/NodeGoat");
await urlInput.type("https://example.com");
await t.click("button", "Analyze app");
for (let i = 0; i < 60 && !(await t.has("github.com/OWASP/NodeGoat")); i++) await sleep(1000);
await sleep(500);
t.ok("repo report shows NO-GO with NoSQL finding", (await t.has("NO-GO")) && (await t.has("NoSQL injection")));
t.ok("website report shows", await t.has("https://example.com/"));
t.ok("secrets are masked in evidence", !(await t.has("Admin_123")));
await t.page.screenshot({ path: "/tmp/frankenstack-shots/analyze.png" });
await t.done();
