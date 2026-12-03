import puppeteer from "puppeteer-core";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true, args: ["--no-sandbox"] });
const p = await (await b.createBrowserContext()).newPage();
await p.setViewport({ width: 1440, height: 900 });
for (const k of ["workbench", "design", "api", "database", "security", "devops"]) {
  await p.goto(`http://localhost:3123/#${k}`, { waitUntil: "networkidle0" }); await sleep(700);
  await p.screenshot({ path: `/tmp/fs-e2e/r-${k}.png` });
}
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await p.goto("http://localhost:3123/#security", { waitUntil: "networkidle0" }); await sleep(600);
await p.screenshot({ path: "/tmp/fs-e2e/r-mobile.png" });
console.log("overflow", await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
await b.close();
