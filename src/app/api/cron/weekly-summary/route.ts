import { NextResponse } from "next/server";
import { withCronAuth } from "@/features/notifications/cron-auth";
import { dispatchWeeklySummary } from "@/features/notifications/weekly-summary";

// Always run fresh — never cache a cron tick.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Weekly "your week in MyList" digest. Meant to be hit once a week by pg_cron
 * (Sundays 20:00 Colombia, UTC-5 = Mondays 01:00 UTC). Auth via shared guard.
 */
const guardedHandle = withCronAuth(dispatchWeeklySummary);

async function handle(request: Request): Promise<Response> {
  try {
    return await guardedHandle(request);
  } catch (error) {
    console.error("[cron/weekly-summary] unexpected error:", error);
    return NextResponse.json({ ok: false, error: "Cron job failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
