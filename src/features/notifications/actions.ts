"use server";

import { z } from "zod";
import { safeActionError } from "@/lib/action-error";
import { createClient } from "@/lib/supabase/server";
import { sendPushToAll, sendPushToUser } from "./send";
import type { ScheduledNotification, SubscribeResult } from "./types";
import { isSafeNotificationPath, isSafePushEndpoint, sanitizeNotificationPath } from "./url";

/**
 * Resolves the current user and confirms they're an admin. Returns the user id
 * on success or a Result-style error — every scheduled-notification action
 * funnels through here so the is_admin check lives in one place (RLS enforces
 * it too, but this gives a clean error instead of a silent empty result).
 */
async function requireAdmin(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Inicia sesión primero" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.is_admin) return { ok: false, error: "No autorizado" };

  return { ok: true, userId: user.id };
}

const subscribeSchema = z.object({
  endpoint: z.string().trim().max(2048).refine(isSafePushEndpoint, "Invalid push endpoint"),
  p256dh: z.string().trim().min(1).max(256),
  auth: z.string().trim().min(1).max(128),
  userAgent: z.string().max(500).optional(),
});

export type SubscribeInput = z.infer<typeof subscribeSchema>;

/**
 * Stores (or refreshes) the current user's push subscription. Because
 * `push_subscriptions` RLS exposes SELECT/INSERT/DELETE (no UPDATE policy),
 * we delete any existing row owned by this user for the same endpoint before
 * inserting — avoiding both RLS 42501 failures on refresh and cross-user
 * endpoint hijacking.
 */
export async function subscribeToPush(input: SubscribeInput): Promise<SubscribeResult> {
  const parsed = subscribeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Inicia sesión primero" };

  const { error: deleteError } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", parsed.data.endpoint)
    .eq("user_id", user.id);
  if (deleteError) {
    return { ok: false, error: safeActionError("notifications.subscribe", deleteError) };
  }

  const { error } = await supabase.from("push_subscriptions").insert({
    user_id: user.id,
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.p256dh,
    auth: parsed.data.auth,
    user_agent: parsed.data.userAgent ?? null,
  });
  if (error) return { ok: false, error: safeActionError("notifications.subscribe", error) };

  return { ok: true };
}

const unsubscribeSchema = z.object({ endpoint: z.string().trim().url().max(2048) });

/**
 * Removes the row matching this endpoint. Scoped by user_id so even if a
 * client lies about the endpoint, RLS still prevents touching someone else's
 * row — but we double-filter for clarity.
 */
export async function unsubscribeFromPush(endpoint: string): Promise<SubscribeResult> {
  const parsed = unsubscribeSchema.safeParse({ endpoint });
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Inicia sesión primero" };

  const { error } = await supabase
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", parsed.data.endpoint)
    .eq("user_id", user.id);
  if (error) return { ok: false, error: safeActionError("notifications.unsubscribe", error) };

  return { ok: true };
}

const testSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(300),
});

/**
 * Sends a one-off test notification to every device of the current user.
 * Title/body come from the client so they're already localised — keeps this
 * action free of any UI strings.
 */
export async function sendTestPush(input: {
  title: string;
  body: string;
}): Promise<SubscribeResult> {
  const parsed = testSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Inicia sesión primero" };

  await sendPushToUser(user.id, {
    title: parsed.data.title,
    body: parsed.data.body,
    url: "/library",
    tag: "test",
  });
  return { ok: true };
}

const optionalInternalPathSchema = z
  .string()
  .trim()
  .max(500)
  .optional()
  .refine((val) => !val || isSafeNotificationPath(val), "Invalid notification path");

const broadcastSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(300),
  url: optionalInternalPathSchema,
});

export type BroadcastInput = z.infer<typeof broadcastSchema>;
export type BroadcastResult =
  | { ok: true; sent: number; failed: number; pruned: number }
  | { ok: false; error: string };

/**
 * Sends a push to every device of every user. Admin-only: we re-check
 * profiles.is_admin server-side because client-side guards are advisory only.
 */
export async function broadcastPushToAll(input: BroadcastInput): Promise<BroadcastResult> {
  const parsed = broadcastSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const { sent, failed, pruned } = await sendPushToAll({
    title: parsed.data.title,
    body: parsed.data.body,
    url: sanitizeNotificationPath(parsed.data.url),
    tag: "broadcast",
  });
  return { ok: true, sent, failed, pruned };
}

const scheduleSchema = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(300),
  url: optionalInternalPathSchema,
  // ISO string built on the client from the local datetime-picker value.
  scheduledFor: z.string().datetime(),
  target: z.enum(["all", "self"]),
});

export type ScheduleInput = z.infer<typeof scheduleSchema>;

/**
 * Queues a notification for a future moment. Admin-only. The dispatcher cron
 * picks it up once `scheduledFor` has passed. target "self" limits delivery to
 * the admin's own devices (for testing a schedule); "all" broadcasts.
 */
export async function createScheduledNotification(input: ScheduleInput): Promise<SubscribeResult> {
  const parsed = scheduleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const cleanUrl = parsed.data.url ? sanitizeNotificationPath(parsed.data.url) : null;

  const supabase = await createClient();
  const { error } = await supabase.from("scheduled_notifications").insert({
    title: parsed.data.title,
    body: parsed.data.body,
    url: cleanUrl,
    scheduled_for: parsed.data.scheduledFor,
    target_user_id: parsed.data.target === "self" ? admin.userId : null,
    created_by: admin.userId,
  });
  if (error) return { ok: false, error: safeActionError("notifications.schedule", error) };

  return { ok: true };
}

export type ListScheduledResult =
  | { ok: true; items: ScheduledNotification[] }
  | { ok: false; error: string };

/**
 * Returns scheduled notifications newest-scheduled first, for the admin list.
 * Reads through RLS (admin-only select policy) — no service-role needed.
 */
export async function listScheduledNotifications(): Promise<ListScheduledResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("scheduled_notifications")
    .select("id, title, body, url, target_user_id, scheduled_for, sent_at, result, created_at")
    .order("scheduled_for", { ascending: false })
    .limit(50);
  if (error) return { ok: false, error: safeActionError("notifications.list", error) };

  const items: ScheduledNotification[] = (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    url: row.url,
    targetUserId: row.target_user_id,
    scheduledFor: row.scheduled_for,
    sentAt: row.sent_at,
    result: (row.result as ScheduledNotification["result"]) ?? null,
    createdAt: row.created_at,
  }));
  return { ok: true, items };
}

/**
 * Cancels (deletes) a pending scheduled notification. Already-sent rows can be
 * removed too — it just clears history. Admin-only via requireAdmin + RLS.
 */
export async function cancelScheduledNotification(id: string): Promise<SubscribeResult> {
  if (!z.string().uuid().safeParse(id).success) {
    return { ok: false, error: "Datos inválidos" };
  }

  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = await createClient();
  const { error } = await supabase.from("scheduled_notifications").delete().eq("id", id);
  if (error) return { ok: false, error: safeActionError("notifications.cancel", error) };

  return { ok: true };
}
