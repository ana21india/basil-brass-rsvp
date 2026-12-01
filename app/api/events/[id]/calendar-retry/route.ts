import { NextResponse } from "next/server";
import { retryCalendar } from "@/lib/agent";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const r = await retryCalendar(id);
    return NextResponse.json({ ok: true, message: `Calendar bookings: ${r.booked} booked, ${r.failed} failed.` });
  } catch (e) {
    return NextResponse.json({ ok: false, message: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}
