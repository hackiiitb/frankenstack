/**
 * Passive website checks: only requests a normal browser visit would make
 * (the page, its http:// variant, one script's source map, security.txt).
 * No probing for hidden files, no form submission, no fuzzing.
 */
import { headerValue, safeFetch, type SafeResponse } from "@/lib/analyzer/netguard";
import type { Finding } from "@/lib/analyzer/types";

export interface SiteSnapshot {
  url: string;
  page: SafeResponse;
  html: string;
  elapsedMs: number;
  httpVariant: SafeResponse | null;
  corsProbe: SafeResponse | null;
  sourceMap: { url: string; status: number } | null;
  securityTxt: boolean;
}

export async function loadSite(raw: string): Promise<SiteSnapshot> {
  const target = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const t0 = Date.now();
  const page = await safeFetch(target, { headers: { accept: "text/html,*/*" }, maxBytes: 3_000_000 });
  const elapsedMs = Date.now() - t0;
  const html = page.body.toString("utf8");
  const final = new URL(page.url);
  const soft = async <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
  const [httpVariant, corsProbe, securityTxt] = await Promise.all([
    final.protocol === "https:" ? soft(safeFetch(`http://${final.host}${final.pathname}`, { maxRedirects: 0, maxBytes: 20_000, timeoutMs: 6_000 })) : Promise.resolve(null),
    soft(safeFetch(page.url, { headers: { origin: "https://cors-check.frankenstack.example" }, maxBytes: 20_000, timeoutMs: 6_000 })),
    soft(safeFetch(`${final.origin}/.well-known/security.txt`, { maxBytes: 20_000, timeoutMs: 6_000 })).then((r) => Boolean(r && r.status === 200 && /contact:/i.test(r.body.toString("utf8")))),
  ]);
  let sourceMap: SiteSnapshot["sourceMap"] = null;
  const script = /<script[^>]+src=["']([^"']+\.js)(?:\?[^"']*)?["']/i.exec(html)?.[1];
  if (script) {
    const mapUrl = `${new URL(script, page.url).toString()}.map`;
    if (new URL(mapUrl).host === final.host) {
      const r = await soft(safeFetch(mapUrl, { method: "HEAD", maxBytes: 1_000, timeoutMs: 6_000 }));
      if (r) sourceMap = { url: mapUrl, status: r.status };
    }
  }
  return { url: page.url, page, html, elapsedMs, httpVariant, corsProbe, sourceMap, securityTxt };
}

const f = (x: Omit<Finding, "confidence"> & { confidence?: Finding["confidence"] }): Finding => ({ confidence: "high", ...x });

export function siteTransport(s: SiteSnapshot): Finding[] {
  const out: Finding[] = [];
  const h = s.page.headers;
  const https = s.url.startsWith("https:");
  if (!https) out.push(f({ rule: "site.no-https", severity: "high", category: "security", title: "Site is served over plain HTTP", location: s.url, explanation: "Everything, including logins and cookies, travels unencrypted.", fix: "Serve the site over HTTPS (free certificates via your host or Let's Encrypt) and redirect HTTP to HTTPS." }));
  if (s.httpVariant && !(s.httpVariant.status >= 300 && s.httpVariant.status < 400 && /^https:/i.test(headerValue(s.httpVariant.headers, "location") ?? ""))) {
    out.push(f({ rule: "site.no-https-redirect", severity: "medium", category: "security", title: "http:// does not redirect to https://", location: `http://${new URL(s.url).host}`, evidence: `HTTP ${s.httpVariant.status}`, explanation: "Visitors who type the bare domain stay on an unencrypted connection.", fix: "Return a 301 from every http:// URL to its https:// equivalent." }));
  }
  const hsts = headerValue(h, "strict-transport-security");
  if (https && !hsts) out.push(f({ rule: "site.no-hsts", severity: "medium", category: "security", title: "No Strict-Transport-Security header", location: s.url, explanation: "Browsers may still try HTTP first, which allows downgrade attacks.", fix: "Send `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`." }));
  else if (hsts && Number(/max-age=(\d+)/i.exec(hsts)?.[1] ?? 0) < 15_552_000) out.push(f({ rule: "site.hsts-short", severity: "low", category: "security", title: "HSTS max-age is under 180 days", location: s.url, evidence: hsts, explanation: "A short max-age weakens the protection between visits.", fix: "Raise max-age to at least 31536000 (one year)." }));
  return out;
}

export function siteHeaders(s: SiteSnapshot): Finding[] {
  const out: Finding[] = [];
  const h = s.page.headers;
  const csp = headerValue(h, "content-security-policy");
  if (!csp) out.push(f({ rule: "site.no-csp", severity: "medium", category: "security", title: "No Content-Security-Policy", location: s.url, explanation: "Any XSS bug can load and run script from anywhere.", fix: "Start with `default-src 'self'; frame-ancestors 'none'; base-uri 'self'` and add the origins your app needs; use nonces instead of 'unsafe-inline' for scripts." }));
  else {
    const scriptSrc = /script-src([^;]*)/i.exec(csp)?.[1] ?? /default-src([^;]*)/i.exec(csp)?.[1] ?? "";
    if (/'unsafe-inline'/.test(scriptSrc) && !/'nonce-|'strict-dynamic'/.test(scriptSrc)) out.push(f({ rule: "site.csp-unsafe-inline", severity: "low", category: "security", title: "CSP allows inline scripts", location: s.url, evidence: `script-src${scriptSrc}`.slice(0, 160), explanation: "'unsafe-inline' cancels most of the XSS protection a CSP gives.", fix: "Use per-request nonces or hashes for inline scripts and drop 'unsafe-inline'." }));
    if (/'unsafe-eval'/.test(scriptSrc)) out.push(f({ rule: "site.csp-unsafe-eval", severity: "low", category: "security", title: "CSP allows eval", location: s.url, explanation: "'unsafe-eval' lets injected strings run as code.", fix: "Remove 'unsafe-eval'; most production bundles do not need it." }));
  }
  if (!headerValue(h, "x-frame-options") && !/frame-ancestors/i.test(csp ?? "")) out.push(f({ rule: "site.no-frame-protection", severity: "low", category: "security", title: "Page can be embedded in other sites' frames", location: s.url, explanation: "Enables clickjacking: a hostile page overlays your buttons.", fix: "Send `X-Frame-Options: DENY` or CSP `frame-ancestors 'none'`." }));
  if (!/nosniff/i.test(headerValue(h, "x-content-type-options") ?? "")) out.push(f({ rule: "site.no-nosniff", severity: "low", category: "security", title: "No X-Content-Type-Options: nosniff", location: s.url, explanation: "Browsers may guess content types and execute uploaded files as script.", fix: "Send `X-Content-Type-Options: nosniff` on every response." }));
  if (!headerValue(h, "referrer-policy")) out.push(f({ rule: "site.no-referrer-policy", severity: "low", category: "security", title: "No Referrer-Policy", location: s.url, explanation: "Full URLs, which can include tokens or IDs, leak to third-party sites.", fix: "Send `Referrer-Policy: strict-origin-when-cross-origin`." }));
  for (const name of ["x-powered-by", "server"]) {
    const v = headerValue(h, name);
    if (v && /\d/.test(v)) out.push(f({ rule: "site.version-disclosure", severity: "low", category: "security", title: `${name} header reveals software version`, location: s.url, evidence: `${name}: ${v}`, explanation: "Exact versions help attackers pick known exploits.", fix: `Remove or genericize the ${name} header (e.g. poweredByHeader: false in Next.js).` }));
  }
  const raw = s.page.headers["set-cookie"];
  const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
  for (const c of cookies.slice(0, 10)) {
    const name = c.split("=")[0]?.trim() ?? "cookie";
    const missing = [!/;\s*secure/i.test(c) && "Secure", !/;\s*httponly/i.test(c) && "HttpOnly", !/;\s*samesite=/i.test(c) && "SameSite"].filter(Boolean);
    if (missing.length === 0) continue;
    const session = /sess|auth|token|sid|jwt/i.test(name);
    out.push(f({ rule: "site.cookie-flags", severity: session ? "medium" : "low", category: "security", title: `Cookie ${name} is missing ${missing.join(", ")}`, location: s.url, evidence: c.split(";")[0]?.replace(/=.+/, "=…"), explanation: "Cookies without these flags can be read by scripts, sent over HTTP, or attached to cross-site requests.", fix: "Set Secure; HttpOnly; SameSite=Lax (or Strict) on session cookies." }));
  }
  const acao = s.corsProbe ? headerValue(s.corsProbe.headers, "access-control-allow-origin") : undefined;
  const creds = s.corsProbe ? /true/i.test(headerValue(s.corsProbe.headers, "access-control-allow-credentials") ?? "") : false;
  if (acao && (acao === "https://cors-check.frankenstack.example" || (acao === "*" && creds))) out.push(f({ rule: "site.cors-reflect", severity: creds ? "high" : "medium", category: "security", title: "CORS accepts an arbitrary origin", location: s.url, evidence: `Access-Control-Allow-Origin: ${acao}${creds ? "; credentials: true" : ""}`, explanation: "A request from an unrelated origin was allowed. With credentials, any site can read logged-in users' data.", fix: "Check Origin against an allow-list; never reflect it blindly." }));
  return out;
}

export function siteHtml(s: SiteSnapshot): Finding[] {
  const out: Finding[] = [];
  const html = s.html;
  if (!/<html/i.test(html)) return out;
  if (s.url.startsWith("https:")) {
    const mixed = /<(script|link|img|iframe|source)\b[^>]+(?:src|href)=["']http:\/\/[^"']+/i.exec(html);
    if (mixed) out.push(f({ rule: "site.mixed-content", severity: "medium", category: "security", title: "HTTPS page loads resources over HTTP", location: s.url, evidence: mixed[0].slice(0, 160), explanation: "Browsers block or warn on mixed content, and HTTP scripts can be tampered with in transit.", fix: "Load every resource over https:// (or protocol-relative to the same origin)." }));
  }
  if (/<html(?![^>]*\blang=)/i.test(html)) out.push(f({ rule: "site.html-no-lang", severity: "low", category: "frontend", title: "<html> has no lang attribute", location: s.url, explanation: "Screen readers cannot pick the right language (WCAG 3.1.1).", fix: "Add lang=\"en\" (or your language) to <html>." }));
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) out.push(f({ rule: "site.no-viewport", severity: "low", category: "frontend", title: "No viewport meta tag", location: s.url, explanation: "Phones render the page zoomed out at desktop width.", fix: "Add <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">." }));
  if (!/<title>[^<]{2,}<\/title>/i.test(html)) out.push(f({ rule: "site.no-title", severity: "low", category: "frontend", title: "Page has no <title>", location: s.url, explanation: "Tabs, bookmarks and search results show the bare URL.", fix: "Add a descriptive <title>." }));
  if (!/<meta[^>]+name=["']description["']/i.test(html)) out.push(f({ rule: "site.no-description", severity: "info", category: "frontend", title: "No meta description", location: s.url, explanation: "Search engines and link previews make up their own summary.", fix: "Add <meta name=\"description\" content=\"…\"> with one plain sentence about the product." }));
  const noAlt = [...html.matchAll(/<img\b(?![^>]*\balt=)[^>]*>/gi)].length;
  if (noAlt) out.push(f({ rule: "site.img-no-alt", severity: "low", category: "frontend", title: `${noAlt} image${noAlt > 1 ? "s" : ""} without alt text on the page`, location: s.url, explanation: "Screen-reader users get no description (WCAG 1.1.1).", fix: "Add alt text, or alt=\"\" for decorative images." }));
  if (s.sourceMap && s.sourceMap.status === 200) out.push(f({ rule: "site.source-maps-public", severity: "low", category: "security", title: "Production source maps are public", location: s.sourceMap.url, explanation: "Anyone can read your original front-end source, including comments and internal endpoints.", fix: "Disable public source maps in production (productionBrowserSourceMaps: false) or upload them only to your error tracker." }));
  if (!s.securityTxt) out.push(f({ rule: "site.no-security-txt", severity: "info", category: "security", title: "No /.well-known/security.txt", location: `${new URL(s.url).origin}/.well-known/security.txt`, explanation: "Researchers who find a vulnerability have no published way to report it.", fix: "Publish security.txt with a Contact: line (RFC 9116)." }));
  if (s.elapsedMs > 1500) out.push(f({ rule: "site.slow-response", severity: "low", category: "performance", confidence: "low", title: `Page took ${(s.elapsedMs / 1000).toFixed(1)} s to load from our server`, location: s.url, explanation: "Measured once from FrankenStack's server region, so treat it as a hint, not a benchmark.", fix: "Check TTFB with WebPageTest or Lighthouse; cache the HTML at the edge or speed up server rendering." }));
  const kb = Math.round(s.page.body.length / 1024);
  if (kb > 600) out.push(f({ rule: "site.heavy-html", severity: "low", category: "performance", title: `HTML document is ${kb} KB`, location: s.url, explanation: "Large HTML (often inlined data) delays first paint on slow connections.", fix: "Move large inline JSON out of the page and paginate long lists." }));
  return out;
}

export function detectSiteStack(s: SiteSnapshot): string[] {
  const h = s.page.headers;
  const stack = new Set<string>();
  const add = (cond: unknown, name: string) => cond && stack.add(name);
  add(/\/_next\/|__NEXT_DATA__/.test(s.html) || /next\.js/i.test(headerValue(h, "x-powered-by") ?? ""), "Next.js");
  add(/wp-content|wp-includes/.test(s.html), "WordPress");
  add(/data-reactroot|react-dom/.test(s.html), "React");
  add(/__NUXT__|\/_nuxt\//.test(s.html), "Nuxt");
  add(headerValue(h, "x-vercel-id"), "Vercel");
  add(headerValue(h, "cf-ray"), "Cloudflare");
  add(headerValue(h, "x-amz-cf-id"), "CloudFront");
  add(/netlify/i.test(headerValue(h, "server") ?? ""), "Netlify");
  add(/<meta[^>]+generator[^>]+webflow/i.test(s.html), "Webflow");
  add(/shopify/i.test(s.html.slice(0, 50_000)), "Shopify");
  return [...stack];
}

export const SITE_RULES = [siteTransport, siteHeaders, siteHtml];
