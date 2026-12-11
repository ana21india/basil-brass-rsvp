import { NextResponse } from "next/server";
import { runTick } from "@/lib/tickRun";
import { getSetting, setSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// What the open dashboard calls every 15 seconds (a browser cannot hold the cron secret).
// It only accepts calls from this site's own pages and runs at most once every 10 seconds, however many tabs are open.
export async function POST(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  const sameSite = site === "same-origin" || (origin !== null && host !== null && new URL(origin).host === host);
  if (!sameSite) return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  const last = Number((await getSetting("poke_last")) ?? 0);
  if (Date.now() - last < 10_000) return NextResponse.json({ ok: true, throttled: true });
  await setSetting("poke_last", String(Date.now()));
  return runTick("dashboard");
}
