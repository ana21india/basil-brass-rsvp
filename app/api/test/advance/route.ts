import { NextResponse } from "next/server";
import { advanceClock, closeClock } from "@/lib/testlab";
import { flushOutbox } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// TEST-ONLY. Moves a test event's clock so browser tests need not wait for real minutes.
// It answers 404 unless ENABLE_TEST_ROUTES=1, and it only ever touches events named TEST-...
// Body: { eventId: "TEST-...", minutes: 10 }  or  { eventId: "TEST-...", close: true }
export async function POST(req: Request) {
  if (process.env.ENABLE_TEST_ROUTES !== "1") return new NextResponse("Not found", { status: 404 });
  try {
    const { eventId, minutes, close } = await req.json();
    if (typeof eventId !== "string" || !eventId.startsWith("TEST-")) {
      return NextResponse.json({ ok: false, error: "only TEST- events can be moved" }, { status: 400 });
    }
    const r = close ? await closeClock(eventId) : await advanceClock(eventId, Number(minutes) || 0);
    await flushOutbox(15_000);
    return NextResponse.json({ ok: true, reminders: r.reminders, closed: r.closed });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}
