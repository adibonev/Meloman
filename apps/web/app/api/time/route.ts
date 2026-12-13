import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/time — the server's clock, for countdowns.
 *
 * Phones and the TV measure how far their own clock is from the server's
 * (`lib/server-clock.ts`), so every screen counts down to the same moment
 * the server checks answers against. No auth and no DB, so the reply is
 * fast and the round-trip estimate is tight.
 */
export function GET() {
  return NextResponse.json(
    { now: Date.now() },
    { headers: { "Cache-Control": "no-store" } }
  );
}
