import { NextResponse, type NextRequest } from "next/server";

/**
 * Content-Security-Policy with a fresh nonce per request. Next.js reads the
 * nonce from the request's CSP header and stamps it on its own inline scripts,
 * so no script runs unless this server emitted it.
 *
 * style-src keeps 'unsafe-inline' because React style={{…}} attributes (the
 * Design Studio preview, score meters) cannot carry a nonce.
 */
export function middleware(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== "production";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  // Pages only: API responses are JSON and static assets need no policy.
  matcher: [{ source: "/((?!api/|_next/static|_next/image|icon.svg|favicon.ico|\\.well-known/).*)", missing: [{ type: "header", key: "next-router-prefetch" }] }],
};
