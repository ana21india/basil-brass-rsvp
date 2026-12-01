import { NextResponse } from "next/server";
import { tick } from "@/lib/agent";
import { pollInbox } from "@/lib/inbox";
import { flushOutbox } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Safe to call as often as you like: every step is idempotent.
// Called by an external pinger every minute and by the dashboard while it is open.
async function run() {
  try {
    const base = await tick();
    const inbox = await pollInbox().catch((e) => ({ configured: true, checked: 0, processed: 0, skipped: 0, error: String(e) }));
    if (inbox.processed > 0) await flushOutbox(30_000);
    return NextResponse.json({ ok: true, ...base, inbox });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}
export const GET = run;
export const POST = run;
