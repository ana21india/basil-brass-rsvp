import { NextResponse } from "next/server";
import { runScenario } from "@/lib/testlab";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const { id } = await req.json();
    return NextResponse.json({ ok: true, run: await runScenario(String(id)) });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "unknown" }, { status: 500 });
  }
}
