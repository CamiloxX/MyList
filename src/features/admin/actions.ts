"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { loadBadgeMap } from "@/features/badges/catalog";
import { pushNewBadges } from "@/features/badges/push-notify";
import { matchesImageMagicBytes } from "@/features/profile/image-validation";
import { safeActionError } from "@/lib/action-error";
import { jikanPoster, jikanTitle, searchJikan } from "@/lib/jikan/search";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { tmdbImage } from "@/lib/tmdb/client";
import { searchTmdb, tmdbTitle, tmdbYear } from "@/lib/tmdb/search";
import { getTmdbTvSummary } from "@/lib/tmdb/tv";
import type { Json } from "@/types/database";
import {
  ALLOWED_BADGE_ICON_MIME,
  type AllowedBadgeIconMime,
  BADGE_ICON_EXT,
  type BadgeFormInput,
  badgeFormSchema,
  badgeIdSchema,
  type CreateBadgeInput,
  createBadgeSchema,
  MAX_BADGE_ICON_BYTES,
} from "./schemas";

export type AdminActionResult = { ok: true } | { ok: false; error: string };
export type AdminActionResultWith<T> = { ok: true; data: T } | { ok: false; error: string };

const NOT_SIGNED_IN = "Inicia sesión primero";
const NOT_AUTHORIZED = "No autorizado";
const INVALID_DATA = "Datos inválidos";

/**
 * Server-side admin gate (Result-style) reused by every mutation here. The
 * badges RLS policies already require is_admin, but checking explicitly turns a
 * silent "0 rows affected" into a clean "No autorizado".
 */
async function requireAdmin(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: NOT_SIGNED_IN };

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin")
    .eq("id", user.id)
    .maybeSingle();
  if (!profile?.is_admin) return { ok: false, error: NOT_AUTHORIZED };

  return { ok: true, userId: user.id };
}

export async function createBadge(
  input: CreateBadgeInput,
): Promise<AdminActionResultWith<{ id: string }>> {
  const parsed = createBadgeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? INVALID_DATA };
  }
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("badges")
    .insert({
      id: parsed.data.id,
      name: parsed.data.name,
      description: parsed.data.description,
      tier: parsed.data.tier,
      criterion: parsed.data.criterion as unknown as Json,
      sort_order: parsed.data.sortOrder,
    })
    .select("id")
    .single();
  if (error || !data) {
    // 23505 = unique_violation (duplicate id)
    if (error?.code === "23505") return { ok: false, error: "Ya existe un logro con ese ID" };
    return { ok: false, error: safeActionError("admin.createBadge", error) };
  }

  revalidatePath("/admin");
  revalidatePath("/badges");
  return { ok: true, data: { id: data.id } };
}

export async function updateBadge(id: string, input: BadgeFormInput): Promise<AdminActionResult> {
  if (!badgeIdSchema.safeParse(id).success) return { ok: false, error: INVALID_DATA };
  const parsed = badgeFormSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? INVALID_DATA };
  }
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("badges")
    .update({
      name: parsed.data.name,
      description: parsed.data.description,
      tier: parsed.data.tier,
      criterion: parsed.data.criterion as unknown as Json,
      sort_order: parsed.data.sortOrder,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: safeActionError("admin.updateBadge", error) };
  if (!data) return { ok: false, error: INVALID_DATA };

  revalidatePath("/admin");
  revalidatePath("/badges");
  return { ok: true };
}

export async function toggleBadgeActive(id: string, isActive: boolean): Promise<AdminActionResult> {
  if (!badgeIdSchema.safeParse(id).success || typeof isActive !== "boolean") {
    return { ok: false, error: INVALID_DATA };
  }
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("badges")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: safeActionError("admin.toggleBadgeActive", error) };
  if (!data) return { ok: false, error: INVALID_DATA };

  revalidatePath("/admin");
  revalidatePath("/badges");
  return { ok: true };
}

export async function deleteBadge(id: string): Promise<AdminActionResult> {
  if (!badgeIdSchema.safeParse(id).success) return { ok: false, error: INVALID_DATA };
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = await createClient();
  // Drop any uploaded icon first (best-effort); the row delete cascades to
  // user_badges via the FK.
  await supabase.storage
    .from("badge-icons")
    .remove(Object.values(BADGE_ICON_EXT).map((ext) => `${id}.${ext}`));

  const { error } = await supabase.from("badges").delete().eq("id", id);
  if (error) return { ok: false, error: safeActionError("admin.deleteBadge", error) };

  revalidatePath("/admin");
  revalidatePath("/badges");
  return { ok: true };
}

/**
 * Uploads a custom icon (WebP, downscaled client-side) to the `badge-icons`
 * bucket at `<badgeId>.<ext>` and points badges.icon_url at it (clearing any
 * Lucide icon_key). The badge must already exist.
 */
export async function uploadBadgeIcon(
  badgeId: string,
  formData: FormData,
): Promise<AdminActionResult> {
  if (!badgeIdSchema.safeParse(badgeId).success) return { ok: false, error: INVALID_DATA };

  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const file = formData.get("file");
  if (!(file instanceof Blob)) return { ok: false, error: INVALID_DATA };
  const mime = file.type;
  if (!ALLOWED_BADGE_ICON_MIME.includes(mime as AllowedBadgeIconMime)) {
    return { ok: false, error: "Formato no soportado (png, jpg o webp)" };
  }
  if (file.size <= 0 || file.size > MAX_BADGE_ICON_BYTES) {
    return { ok: false, error: "La imagen es demasiado grande (máx 1 MB)" };
  }
  if (!(await matchesImageMagicBytes(file, mime as AllowedBadgeIconMime))) {
    return { ok: false, error: INVALID_DATA };
  }

  const supabase = await createClient();
  const { data: existingBadge } = await supabase
    .from("badges")
    .select("id")
    .eq("id", badgeId)
    .maybeSingle();
  if (!existingBadge) return { ok: false, error: INVALID_DATA };

  const ext = BADGE_ICON_EXT[mime as AllowedBadgeIconMime];
  const path = `${badgeId}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from("badge-icons")
    .upload(path, file, { upsert: true, contentType: mime, cacheControl: "3600" });
  if (uploadError)
    return { ok: false, error: safeActionError("admin.uploadBadgeIcon", uploadError) };

  const { data: publicUrl } = supabase.storage.from("badge-icons").getPublicUrl(path);
  const url = `${publicUrl.publicUrl}?v=${Date.now()}`;

  const { error } = await supabase
    .from("badges")
    .update({ icon_url: url, icon_key: null, updated_at: new Date().toISOString() })
    .eq("id", badgeId);
  if (error) return { ok: false, error: safeActionError("admin.uploadBadgeIcon", error) };

  // Clear other formats only after upload + DB update succeed.
  const others = (Object.values(BADGE_ICON_EXT) as string[]).filter((e) => e !== ext);
  if (others.length > 0) {
    await supabase.storage.from("badge-icons").remove(others.map((e) => `${badgeId}.${e}`));
  }

  revalidatePath("/admin");
  revalidatePath("/badges");
  return { ok: true };
}

export async function removeBadgeIcon(badgeId: string): Promise<AdminActionResult> {
  if (!badgeIdSchema.safeParse(badgeId).success) return { ok: false, error: INVALID_DATA };
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = await createClient();
  await supabase.storage
    .from("badge-icons")
    .remove(Object.values(BADGE_ICON_EXT).map((ext) => `${badgeId}.${ext}`));
  const { data, error } = await supabase
    .from("badges")
    .update({ icon_url: null, updated_at: new Date().toISOString() })
    .eq("id", badgeId)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: safeActionError("admin.removeBadgeIcon", error) };
  if (!data) return { ok: false, error: INVALID_DATA };

  revalidatePath("/admin");
  revalidatePath("/badges");
  return { ok: true };
}

export type BadgeSeriesResult = {
  source: "tmdb";
  sourceId: string;
  mediaKind: "tv";
  title: string;
  year: number | null;
  posterUrl: string | null;
};

/**
 * Title search for the `title_season` condition. Only TMDB series are returned:
 * season tracking only exists for TMDB tv (movies have no seasons; anime via
 * Jikan never records a season_number), so other kinds could never auto-unlock.
 */
export async function searchSeriesForBadge(query: string): Promise<BadgeSeriesResult[]> {
  const admin = await requireAdmin();
  if (!admin.ok) return [];
  const q = query.trim().slice(0, 120);
  if (q.length < 2) return [];
  try {
    const results = await searchTmdb(q);
    return results
      .filter((item) => item.media_type === "tv")
      .slice(0, 8)
      .map((item) => ({
        source: "tmdb" as const,
        sourceId: String(item.id),
        mediaKind: "tv" as const,
        title: tmdbTitle(item),
        year: tmdbYear(item),
        posterUrl: tmdbImage(item.poster_path, "w92"),
      }));
  } catch {
    return [];
  }
}

export type BadgeTitleResult = {
  source: "tmdb" | "anilist";
  sourceId: string;
  mediaKind: "movie" | "tv" | "anime";
  title: string;
  year: number | null;
  posterUrl: string | null;
};

/**
 * Title search for the `title_completed` condition. Unlike title_season this
 * spans movies, series AND anime — the badge unlocks when the user marks that
 * title as watched (status), which every kind supports. Captures the same
 * source/sourceId/mediaKind the library stores so the match lines up.
 */
export async function searchTitlesForBadge(
  query: string,
  type: "tmdb" | "anime",
): Promise<BadgeTitleResult[]> {
  const admin = await requireAdmin();
  if (!admin.ok) return [];
  const q = query.trim().slice(0, 120);
  if (q.length < 2) return [];
  try {
    if (type === "anime") {
      const results = await searchJikan(q);
      return results.slice(0, 8).map((item) => ({
        source: "anilist" as const,
        sourceId: String(item.mal_id),
        mediaKind: "anime" as const,
        title: jikanTitle(item),
        year: item.year ?? null,
        posterUrl: jikanPoster(item),
      }));
    }
    const results = await searchTmdb(q);
    return results.slice(0, 8).map((item) => ({
      source: "tmdb" as const,
      sourceId: String(item.id),
      mediaKind: item.media_type,
      title: tmdbTitle(item),
      year: tmdbYear(item),
      posterUrl: tmdbImage(item.poster_path, "w92"),
    }));
  } catch {
    return [];
  }
}

export type BadgeSeasonOption = { season: number; name: string };
export type BadgeSeriesDetail = { title: string | null; seasons: BadgeSeasonOption[] };

const TMDB_ID_RE = /^[0-9]{1,20}$/;

/**
 * Series title + seasons for the `title_season` picker. The title lets the edit
 * view show the chosen series by name instead of its numeric id.
 */
export async function getSeriesSeasonsForBadge(sourceId: string): Promise<BadgeSeriesDetail> {
  const admin = await requireAdmin();
  if (!admin.ok) return { title: null, seasons: [] };
  const cleanId = sourceId.trim();
  if (!TMDB_ID_RE.test(cleanId)) return { title: null, seasons: [] };
  const detail = await getTmdbTvSummary(cleanId);
  if (!detail) return { title: null, seasons: [] };
  return {
    title: detail.name,
    seasons: detail.seasons.map((s) => ({ season: s.season_number, name: s.name })),
  };
}

const LIBRARY_ID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/**
 * Resolves a library link (…/library/<id>) or a raw media_items id to the title
 * behind it — source/sourceId/mediaKind plus a display title — so an admin can
 * pin a badge to a title the text search can't find by name. Reads under the
 * admin's own RLS (their library), which is exactly where the pasted link lives.
 */
export async function resolveTitleFromLibrary(
  input: string,
): Promise<AdminActionResultWith<BadgeTitleResult>> {
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const match = (input ?? "").match(LIBRARY_ID_RE);
  if (!match) return { ok: false, error: "Pega un enlace de tu biblioteca o un ID válido" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_items")
    .select("source, source_id, kind, title, year, poster_url")
    .eq("id", match[0])
    .maybeSingle();
  if (error) return { ok: false, error: safeActionError("admin.resolveTitleFromLibrary", error) };
  if (!data) return { ok: false, error: "No encontré ese título en tu biblioteca" };

  return {
    ok: true,
    data: {
      source: data.source,
      sourceId: data.source_id,
      mediaKind: data.kind,
      title: data.title,
      year: data.year,
      posterUrl: data.poster_url,
    },
  };
}

// ============================================================================
// Grant badges by hand (Fase 3)
// ============================================================================

const userIdSchema = z.string().uuid();

export type GrantUser = {
  id: string;
  displayName: string | null;
  avatarUrl: string | null;
};

/** Escapes PostgreSQL LIKE/ILIKE pattern metacharacters (`\`, `%`, `_`). */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/** Searches users by display name for the manual-grant tool. */
export async function searchUsersForGrant(query: string): Promise<GrantUser[]> {
  const admin = await requireAdmin();
  if (!admin.ok) return [];
  const q = query.trim().slice(0, 100);
  if (q.length < 2) return [];

  // Service-role: the blanket profiles read policy is removed (security
  // hardening), so this admin-only cross-user search runs with the service-role
  // client. requireAdmin() above is the access gate.
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url")
    .ilike("display_name", `%${escapeLikePattern(q)}%`)
    .order("display_name", { ascending: true })
    .limit(8);
  if (error || !data) return [];
  return data.map((row) => ({
    id: row.id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
  }));
}

/** Badge ids a given user has already unlocked (for the grant checklist). */
export async function getGrantedBadgeIds(userId: string): Promise<string[]> {
  const admin = await requireAdmin();
  if (!admin.ok) return [];
  if (!userIdSchema.safeParse(userId).success) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_badges")
    .select("badge_id")
    .eq("user_id", userId);
  if (error || !data) return [];
  return data.map((row) => row.badge_id);
}

/**
 * Grants a badge to a user by hand. Idempotent (a duplicate is treated as
 * success). Fires the same push notification the user would get on an automatic
 * unlock, but only when the badge was actually newly granted.
 */
export async function grantBadge(userId: string, badgeId: string): Promise<AdminActionResult> {
  if (!userIdSchema.safeParse(userId).success || !badgeIdSchema.safeParse(badgeId).success) {
    return { ok: false, error: INVALID_DATA };
  }
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = await createClient();
  const { error } = await supabase
    .from("user_badges")
    .insert({ user_id: userId, badge_id: badgeId });
  if (error) {
    // 23505 = already has it → idempotent success, no push.
    if (error.code === "23505") {
      revalidatePath("/admin");
      return { ok: true };
    }
    return { ok: false, error: safeActionError("admin.grantBadge", error) };
  }

  // Best-effort push using the same format as an automatic unlock.
  try {
    const def = (await loadBadgeMap(supabase)).get(badgeId);
    if (def) await pushNewBadges(userId, [def]);
  } catch (err) {
    console.warn("[admin] grant push failed", err);
  }

  revalidatePath("/admin");
  revalidatePath("/badges");
  return { ok: true };
}

/** Revokes a badge from a user by hand. */
export async function revokeBadge(userId: string, badgeId: string): Promise<AdminActionResult> {
  if (!userIdSchema.safeParse(userId).success || !badgeIdSchema.safeParse(badgeId).success) {
    return { ok: false, error: INVALID_DATA };
  }
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = await createClient();
  const { error } = await supabase
    .from("user_badges")
    .delete()
    .eq("user_id", userId)
    .eq("badge_id", badgeId);
  if (error) return { ok: false, error: safeActionError("admin.revokeBadge", error) };

  revalidatePath("/admin");
  revalidatePath("/badges");
  return { ok: true };
}

// ============================================================================
// Official lists
// ============================================================================

const listIdSchema = z.string().uuid();

/**
 * Marks a list as official (curated by an admin, shown to everyone with a
 * verified badge) or clears that status. Uses the service-role client so an
 * admin can publish any list regardless of ownership. It only flips is_official
 * and never touches the owner's visibility — official lists surface via the
 * is_official flag alone. The column is also guarded at the DB level (a trigger
 * lets only admins flip it).
 */
export async function setListOfficial(
  listId: string,
  official: boolean,
): Promise<AdminActionResult> {
  if (!listIdSchema.safeParse(listId).success || typeof official !== "boolean") {
    return { ok: false, error: INVALID_DATA };
  }
  const admin = await requireAdmin();
  if (!admin.ok) return admin;

  const supabase = createServiceRoleClient();
  // Only flip is_official; never overwrite the owner's visibility. Official lists
  // surface via is_official (getOfficialLists + the lists_select_official policy +
  // getSharedList), so forcing visibility='public' here is unnecessary and would
  // leave a user's previously private list permanently public in Discover even
  // after it is de-officialized.
  const { data, error } = await supabase
    .from("lists")
    .update({ is_official: official })
    .eq("id", listId)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: safeActionError("admin.setListOfficial", error) };
  if (!data) return { ok: false, error: INVALID_DATA };

  revalidatePath("/admin");
  revalidatePath("/lists");
  revalidatePath("/lists/discover");
  revalidatePath(`/lists/${listId}`);
  return { ok: true };
}
