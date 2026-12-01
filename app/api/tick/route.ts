import { NextResponse, after } from "next/server";
import { tick } from "@/lib/agent";
import { pollInbox, inboxConfigured } from "@/lib/inbox";
import { flushOutbox } from "@/lib/email";
import { getSetting, setSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Safe to call as often as you like: every step is idempotent.
// Called every minute by a timer service (if you add one) and every 15 seconds by an open dashboard.
//
// Order matters:
//  1. read guest replies from Gmail FIRST, so a guest who already answered is not sent a reminder
//     and an answer that reached the mailbox before the deadline still counts as on time;
//  2. then send reminders and close any window that is due;
//  3. sending mail continues in the background so the caller is never kept waiting for it.
async function run() {
  try {
    let inbox: unknown = { skipped: "checked recently" };
    if (inboxConfigured()) {
      // At most one Gmail check every ~10 seconds, however many callers there are.
      const last = Number((await getSetting("inbox_last_poll")) ?? 0);
      if (Date.now() - last > 10_000) {
        await setSetting("inbox_last_poll", String(Date.now()));
        inbox = await pollInbox(30_000).catch((e) => ({ configured: true, checked: 0, processed: 0, skipped: 0, pending: 0, error: String(e) }));
      }
    }
    const base = await tick({ flush: false });
    after(async () => {
      try {
        await flushOutbox(40_000);
      } catch (e) {
        console.error("sending queued mail failed", e);
      }
    });
    return NextResponse.json({ ok: true, ...base, inbox, background: "sending mail" });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}
export const GET = run;
export const POST = run;
