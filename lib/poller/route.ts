// app/api/poll/route.ts
import { NextResponse } from "next/server";
import { runPoll } from "@/lib/poller";

export const dynamic = "force-dynamic"; // never cache
export const maxDuration = 60;          // seconds (work stays well under 30s)

export async function GET(request: Request) {
  // Require: Authorization: Bearer <POLL_SECRET>
  if (request.headers.get("authorization") !== `Bearer ${process.env.POLL_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await runPoll();
    return NextResponse.json({ ok: true, ...result });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message ?? "poll failed" }, { status: 500 });
  }
}