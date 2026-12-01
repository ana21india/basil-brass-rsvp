import { NextResponse } from "next/server";
import { SCENARIOS, latestRuns, deleteAllTestEvents } from "@/lib/testlab";
import { getSetting } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const runs = await latestRuns();
    return NextResponse.json({
      scenarios: SCENARIOS.map(({ id, category, name, description }) => ({ id, category, name, description })),
      runs,
      liveMail: (await getSetting("test_live_mail")) === "1",
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}

export async function DELETE() {
  await deleteAllTestEvents();
  return NextResponse.json({ ok: true });
}
