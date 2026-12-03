/** Uptime probe. Point an uptime monitor (UptimeRobot, Better Stack, Vercel checks) at this URL. */
import { rateLimitMode } from "@/lib/analyzer/service";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    {
      status: "ok",
      time: new Date().toISOString(),
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
      region: process.env.VERCEL_REGION ?? "local",
      rateLimit: rateLimitMode(),
      apiKeysRequired: Boolean(process.env.FRANKENSTACK_API_KEYS),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
