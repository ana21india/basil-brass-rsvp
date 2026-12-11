import { NextResponse } from "next/server";
import { cronAuthStatus } from "@/lib/cronAuth";
import { runTick } from "@/lib/tickRun";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// The timer service calls this every minute with the header  Authorization: Bearer <CRON_SECRET>.
//  503: CRON_SECRET is not set on the server, so the endpoint stays closed
//  401: the header is missing or wrong
// The open dashboard does not use this route; it calls the throttled same-origin /api/poke instead.
async function run(req: Request) {
  const status = cronAuthStatus(req.headers.get("authorization"), process.env.CRON_SECRET);
  if (status === 503) return NextResponse.json({ ok: false, error: "CRON_SECRET is not configured on the server" }, { status: 503 });
  if (status === 401) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  return runTick("cron");
}
export const GET = run;
export const POST = run;
