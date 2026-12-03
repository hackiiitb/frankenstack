// Screenshots of every organ at 1440 and the Security organ at 390.
import { BASE, open, sleep } from "./harness.mjs";
const out = process.argv[2] ?? "/tmp/frankenstack-shots";
(await import("node:fs")).mkdirSync(out, { recursive: true });
const t = await open();
for (const k of ["workbench", "design", "api", "database", "security", "devops"]) {
  await t.page.goto(`${BASE}#${k}`, { waitUntil: "networkidle0" }); await sleep(700);
  await t.page.screenshot({ path: `${out}/${k}.png` });
}
await t.page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await t.page.goto(`${BASE}#security`, { waitUntil: "networkidle0" }); await sleep(600);
await t.page.screenshot({ path: `${out}/mobile.png` });
await t.done();
