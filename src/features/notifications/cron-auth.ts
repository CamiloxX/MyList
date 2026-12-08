import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env/server";

function sha256Digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function isBearerMatch(header: string | null, secret: string): boolean {
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  return timingSafeEqual(sha256Digest(header), sha256Digest(expected));
}

/**
 * Wraps a cron job's work function with the shared bearer-secret guard used by
 * every /api/cron/* route. Without CRON_SECRET configured the endpoint is inert
 * (503) so it can't be abused before it's wired; with it set, the caller must
 * present `Authorization: Bearer <secret>` (verified in constant time) or get 401.
 *
 * Trigger-agnostic: pg_net issues POST, Vercel Cron issues GET — wire both to
 * the returned handler. The work function's result is spread into the JSON
 * response alongside `ok: true`.
 */
export function withCronAuth<T extends object>(
  work: () => Promise<T>,
): (request: Request) => Promise<Response> {
  return async (request: Request) => {
    const secret = serverEnv.CRON_SECRET;
    if (!secret) {
      return NextResponse.json({ ok: false, error: "Cron not configured" }, { status: 503 });
    }

    const auth = request.headers.get("authorization");
    if (!isBearerMatch(auth, secret)) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    try {
      const result = await work();
      return NextResponse.json({ ok: true, ...result });
    } catch (err) {
      console.error("[cron] job execution failed:", err);
      return NextResponse.json({ ok: false, error: "Internal error" }, { status: 500 });
    }
  };
}
