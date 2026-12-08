import { NextResponse } from "next/server";
import { withCronAuth } from "@/features/notifications/cron-auth";
import { dispatchNewEpisodes } from "@/features/notifications/new-episodes";

// Always run fresh — never cache a cron tick.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Daily new-episode check for shows the user is watching (TV via TMDB, anime
 * via Jikan). Meant to be hit once a day by pg_cron (10:00 Colombia, UTC-5 =
 * 15:00 UTC). Auth via the shared bearer guard.
 */
const guardedHandle = withCronAuth(dispatchNewEpisodes);

async function handle(request: Request): Promise<Response> {
  try {
    return await guardedHandle(request);
  } catch (error) {
    console.error("[cron/new-episodes] unexpected error:", error);
    return NextResponse.json({ ok: false, error: "Cron job failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
