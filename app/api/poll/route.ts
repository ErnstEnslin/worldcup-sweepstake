// app/api/poll/route.ts
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic"; // never cache
export const maxDuration = 60;          // seconds (work stays well under 30s)

export async function GET(request: Request) {
  const secret = process.env.POLL_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    // Load privileged configuration only after authorisation.
    const { runPoll } = await import("@/lib/poller");
    const result = await runPoll();
    return NextResponse.json({ ok: true, ...result });
  } catch {
    return NextResponse.json({ ok: false, error: "poll failed" }, { status: 500 });
  }
}
