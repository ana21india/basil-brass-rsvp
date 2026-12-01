import { NextResponse, after } from "next/server";
import { tick } from "@/lib/agent";
import { pollInbox, inboxConfigured } from "@/lib/inbox";
import { flushOutbox } from "@/lib/email";
import { getSetting, setSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Safe to call as often as you like: every step is idempotent.
// Called every minute by the timer service and every 15 seconds by an open dashboard.
// The quick work (reminders, closing windows) happens before the response; sending
// mail and reading Gmail replies continue in the background so the caller is never kept waiting.
async function run() {
  try {
    const base = await tick({ flush: false });
    after(async () => {
      try {
        await flushOutbox(40_000);
        if (inboxConfigured()) {
          // At most one Gmail check every ~10 seconds, however many callers there are.
          const last = Number((await getSetting("inbox_last_poll")) ?? 0);
          if (Date.now() - last > 10_000) {
            await setSetting("inbox_last_poll", String(Date.now()));
            const r = await pollInbox(40_000);
            if (r.processed > 0) await flushOutbox(40_000);
          }
        }
      } catch (e) {
        console.error("tick background work failed", e);
      }
    });
    return NextResponse.json({ ok: true, ...base, background: "sending mail and checking Gmail replies" });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}
export const GET = run;
export const POST = run;
