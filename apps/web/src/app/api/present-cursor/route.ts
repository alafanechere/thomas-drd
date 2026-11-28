import { NextResponse } from "next/server";
import { writePresentCursor } from "@/lib/load-athlete";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    athleteId?: string;
    date?: string;
  } | null;

  if (!body?.athleteId || !body.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  await writePresentCursor(body.athleteId, body.date);
  return NextResponse.json({ ok: true });
}
