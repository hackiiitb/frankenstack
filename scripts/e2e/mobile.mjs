// Every organ at 390px on a touch device: reports any element wider than the viewport.
import fs from "node:fs";
import { BASE, open, sleep } from "./harness.mjs";
fs.mkdirSync("/tmp/frankenstack-shots", { recursive: true });
const t = await open();
await t.page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
for (const k of ["workbench", "design", "api", "database", "security", "devops", "analyze"]) {
  await t.page.goto(`${BASE}#${k}`, { waitUntil: "networkidle0" }); await sleep(1500);
  const r = await t.page.evaluate(() => ({ inner: window.innerWidth, doc: document.documentElement.scrollWidth }));
  t.ok(`mobile ${k}: fits 390px`, r.inner === 390 && r.doc <= r.inner + 1, `layout ${r.inner}, content ${r.doc}`);
  await t.page.screenshot({ path: `/tmp/frankenstack-shots/m-${k}.png` });
}
await t.done();
