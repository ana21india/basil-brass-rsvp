import { NextResponse } from "next/server";
import { setSetting } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { liveMail } = await req.json();
  await setSetting("test_live_mail", liveMail ? "1" : "0");
  return NextResponse.json({ ok: true, liveMail: !!liveMail });
}
