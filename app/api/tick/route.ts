import { NextResponse } from "next/server";
import { tick } from "@/lib/agent";
import { pollInbox, inboxConfigured } from "@/lib/inbox";
import { flushOutbox } from "@/lib/email";
import { getSetting, setSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Safe to call as often as you like: every step is idempotent.
// Called by the dashboard while it is open (and by an external pinger, if you add one).
async function run() {
  try {
    const base = await tick();
    let inbox: Awaited<ReturnType<typeof pollInbox>> | { skipped: "checked recently" } = { skipped: "checked recently" };
    if (inboxConfigured()) {
      // At most one Gmail check every ~10 seconds, however many dashboards are open.
      const last = Number((await getSetting("inbox_last_poll")) ?? 0);
      if (Date.now() - last > 10_000) {
        await setSetting("inbox_last_poll", String(Date.now()));
        inbox = await pollInbox(30_000).catch((e) => ({ configured: true, checked: 0, processed: 0, skipped: 0, pending: 0, error: String(e) }));
        if ("processed" in inbox && inbox.processed > 0) await flushOutbox(30_000);
      }
    }
    return NextResponse.json({ ok: true, ...base, inbox });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}
export const GET = run;
export const POST = run;
