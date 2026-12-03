/**
 * Outbound HTTP for the analyzer, hardened against SSRF:
 * - http/https only, ports 80/443 (or explicit public ports), no credentials in URLs;
 * - every connection's resolved IP is checked at connect time (blocks DNS rebinding);
 * - private, loopback, link-local, CGNAT, multicast and metadata ranges are refused;
 * - redirects are followed manually and re-checked, with caps on count, size and time.
 */
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { AnalysisError } from "@/lib/analyzer/types";

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}

const V4_BLOCKS: Array<[string, number]> = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];

export function isBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const n = v4ToInt(ip);
    return V4_BLOCKS.some(([base, bits]) => (n >>> (32 - bits)) === (v4ToInt(base) >>> (32 - bits)));
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped?.[1]) return isBlockedIp(mapped[1]);
    return lower === "::" || lower === "::1" || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || /^ff/.test(lower) || lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8");
  }
  return true;
}

/** `lookup` used for every socket: resolves, then refuses blocked addresses. */
const guardedLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = Array.isArray(addresses) ? addresses : [];
    const ok = list.find((a) => !isBlockedIp(a.address));
    if (!ok || list.some((a) => isBlockedIp(a.address))) {
      return callback(new AnalysisError(`Refusing to connect to non-public address for ${hostname}`, 400) as NodeJS.ErrnoException, "", 4);
    }
    if (options.all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, [ok]);
    callback(null, ok.address, ok.family);
  });
};

export interface SafeResponse {
  url: string;
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
  redirects: string[];
  truncated: boolean;
}

export interface SafeFetchOptions {
  method?: "GET" | "HEAD" | "POST";
  headers?: Record<string, string>;
  body?: string;
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
}

export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AnalysisError(`Not a valid URL: ${raw.slice(0, 100)}`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new AnalysisError("Only http and https URLs are allowed.");
  if (url.username || url.password) throw new AnalysisError("URLs with embedded credentials are not allowed.");
  if (url.port && !["80", "443", "8080", "8443"].includes(url.port)) throw new AnalysisError("Only ports 80, 443, 8080 and 8443 are allowed.");
  if (net.isIP(url.hostname.replace(/^\[|\]$/g, "")) && isBlockedIp(url.hostname.replace(/^\[|\]$/g, ""))) throw new AnalysisError("Private or local addresses are not allowed.");
  if (/^(localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i.test(url.hostname)) throw new AnalysisError("Local hostnames are not allowed.");
  return url;
}

function once(url: URL, opts: SafeFetchOptions): Promise<Omit<SafeResponse, "redirects" | "url">> {
  const max = opts.maxBytes ?? 2_000_000;
  const lib = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      url,
      {
        method: opts.method ?? "GET",
        headers: { "user-agent": "FrankenStack-Analyzer/1.0 (+https://frankenstack-phi.vercel.app)", accept: "*/*", ...opts.headers },
        lookup: guardedLookup,
        timeout: opts.timeoutMs ?? 10_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        res.on("data", (c: Buffer) => {
          if (size + c.length > max) {
            truncated = true;
            chunks.push(c.subarray(0, max - size));
            size = max;
            res.destroy();
            return;
          }
          chunks.push(c);
          size += c.length;
        });
        const done = () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks), truncated });
        res.on("end", done);
        res.on("close", done);
        res.on("error", (e) => (truncated ? done() : reject(e)));
      },
    );
    req.on("timeout", () => req.destroy(new AnalysisError(`Timed out fetching ${url.host}`, 504)));
    req.on("error", reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

export async function safeFetch(raw: string, opts: SafeFetchOptions = {}): Promise<SafeResponse> {
  let url = assertPublicUrl(raw);
  const redirects: string[] = [];
  for (let hop = 0; hop <= (opts.maxRedirects ?? 4); hop++) {
    const res = await once(url, opts);
    const loc = res.headers.location;
    if (res.status >= 300 && res.status < 400 && typeof loc === "string") {
      redirects.push(url.toString());
      url = assertPublicUrl(new URL(loc, url).toString());
      continue;
    }
    return { ...res, url: url.toString(), redirects };
  }
  throw new AnalysisError("Too many redirects.");
}

export function headerValue(h: SafeResponse["headers"], name: string): string | undefined {
  const v = h[name.toLowerCase()];
  return Array.isArray(v) ? v.join(", ") : v;
}
