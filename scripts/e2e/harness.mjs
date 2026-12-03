// Shared helpers for the browser suites. Uses the locally installed Chrome.
import fs from "node:fs";
import puppeteer from "puppeteer-core";

// Every suite may save screenshots here; create it once so fresh CI machines work.
export const SHOTS = "/tmp/frankenstack-shots";
fs.mkdirSync(SHOTS, { recursive: true });

export const BASE = process.env.E2E_URL ?? "http://localhost:3123/";
export const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function open() {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--no-sandbox"] });
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
  page.on("response", (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`));
  const results = [];
  const t = {
    browser, ctx, page, errors, results,
    ok(name, cond, extra = "") {
      results.push(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  · " + extra : ""}`);
      if (!cond) process.exitCode = 1;
    },
    text: () => page.evaluate(() => document.body.innerText),
    has: async (s) => (await page.evaluate(() => document.body.innerText)).includes(s),
    score: async () => Number((await page.$eval('header [aria-label^="readiness"]', (el) => el.getAttribute("aria-label"))).match(/(\d+) out/)[1]),
    verdict: () => page.$eval("header", (h) => (h.innerText.match(/\b(NO-GO|CONDITIONAL|GO)\b/) ?? [])[1]),
    async click(sel, label, exact = false) {
      for (const h of await page.$$(sel)) {
        const s = (await h.evaluate((el) => el.textContent ?? "")).trim();
        if (exact ? s === label : s.includes(label)) {
          // Center first so a toast in the corner cannot sit over the target.
          await h.evaluate((el) => el.scrollIntoView({ block: "center" }));
          await h.click(); await sleep(350); return true;
        }
      }
      return false;
    },
    nav: (label) => t.click("nav[aria-label=Organs] button", label),
    async toggle(label, want) {
      for (const h of await page.$$("button[role=switch]")) {
        const id = await h.evaluate((el) => el.id);
        const l = await page.$eval(`label[for="${id}"]`, (x) => x.textContent ?? "").catch(() => "");
        if (!l.startsWith(label)) continue;
        if (((await h.evaluate((el) => el.getAttribute("aria-checked"))) === "true") !== want) { await h.evaluate((el) => el.scrollIntoView({ block: "center" })); await h.click(); await sleep(350); }
        return true;
      }
      return false;
    },
    async done() {
      await browser.close();
      console.log(results.join("\n"));
      console.log(errors.length ? `\nBROWSER ERRORS:\n${[...new Set(errors)].join("\n")}` : "\nNo browser console errors.");
    },
  };
  return t;
}
