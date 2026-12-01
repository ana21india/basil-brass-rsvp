import { NextResponse } from "next/server";
import { setEventStart } from "@/lib/agent";

export const runtime = "nodejs";
export const maxDuration = 60;

// Body: { start: "2026-12-05T19:00" }  (India time)  or  { start: null } to clear.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const { start } = await req.json();
    let ms: number | null = null;
    if (start) {
      ms = Date.parse(String(start).length === 16 ? `${start}:00+05:30` : String(start));
      if (!Number.isFinite(ms)) return NextResponse.json({ ok: false, message: "That date and time is not valid." }, { status: 400 });
    }
    return NextResponse.json(await setEventStart(id, ms));
  } catch (e) {
    return NextResponse.json({ ok: false, message: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}
