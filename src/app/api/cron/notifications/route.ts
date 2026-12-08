import { NextResponse } from "next/server";
import { withCronAuth } from "@/features/notifications/cron-auth";
import { dispatchDueNotifications } from "@/features/notifications/dispatch";

// Always run fresh — never cache a cron tick.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Dispatches any due scheduled notifications. Trigger-agnostic: Supabase
 * pg_cron (via pg_net, every minute — free on Hobby) or Vercel Cron (Pro) can
 * both call it. Auth handled by the shared {@link withCronAuth} guard.
 */
const guardedHandle = withCronAuth(dispatchDueNotifications);

async function handle(request: Request): Promise<Response> {
  try {
    return await guardedHandle(request);
  } catch (error) {
    console.error("[cron/notifications] unexpected error:", error);
    return NextResponse.json({ ok: false, error: "Cron job failed" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
