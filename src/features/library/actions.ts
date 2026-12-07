"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { evaluateAndPersist } from "@/features/badges/evaluator";
import type { BadgeDefinition } from "@/features/badges/types";
import { getAnilistStreamingProviders } from "@/lib/anilist/streaming";
import { getJikanAiringStatus } from "@/lib/jikan/airing";
import { createClient } from "@/lib/supabase/server";
import {
  getTmdbSeasonEpisodes,
  getTmdbTvAiringStatus,
  getTmdbTvSeasons,
  type SeasonEpisodeItem,
} from "@/lib/tmdb/tv";
import type { Database, Json } from "@/types/database";
import {
  computeTvTotalProgress,
  readSeasonProgressMap,
  writeSeasonProgressToMetadata,
} from "./episode-progress";
import {
  type AddToLibraryInput,
  addToLibrarySchema,
  type SetEpisodesWatchedInput,
  setEpisodesWatchedSchema,
  type WatchEntryInput,
  watchEntrySchema,
} from "./schemas";

export type LibraryActionResult =
  | { ok: true; newBadges?: BadgeDefinition[] }
  | { ok: false; error: string };
export type LibraryActionResultWith<T> =
  | { ok: true; data: T; newBadges?: BadgeDefinition[] }
  | { ok: false; error: string };

type MediaStatus = Database["public"]["Enums"]["media_status"];

const statusSchema = z.enum(["watching", "watched", "pending", "dropped"]);
const idSchema = z.string().uuid();

/**
 * Whether a TV/anime title is currently airing (or returning with more
 * episodes coming). Movies and any lookup failure resolve to false.
 */
async function isCurrentlyAiring(source: string, kind: string, sourceId: string): Promise<boolean> {
  if (kind === "tv" && source === "tmdb") {
    return (await getTmdbTvAiringStatus(sourceId)) === "airing";
  }
  if (kind === "anime" && source === "anilist") {
    return (await getJikanAiringStatus(sourceId)) === "airing";
  }
  return false;
}

/**
 * Adds a TMDB or AniList item to the current user's library.
 * Idempotent via the unique (user_id, source, source_id, kind) constraint:
 * a second call updates metadata in place rather than creating a duplicate.
 */
export async function addToLibrary(input: AddToLibraryInput): Promise<LibraryActionResult> {
  const parsed = addToLibrarySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos inválidos al agregar a la biblioteca" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Inicia sesión primero" };
  }

  // Auto-enable new-episode notifications when adding a still-airing series or
  // anime, so the user starts getting alerts without an extra step.
  const notifyEpisodes = await isCurrentlyAiring(
    parsed.data.source,
    parsed.data.kind,
    parsed.data.sourceId,
  );

  const { error } = await supabase.from("media_items").upsert(
    {
      user_id: user.id,
      source: parsed.data.source,
      source_id: parsed.data.sourceId,
      kind: parsed.data.kind,
      title: parsed.data.title,
      original_title: parsed.data.originalTitle ?? null,
      poster_url: parsed.data.posterUrl ?? null,
      year: parsed.data.year ?? null,
      runtime_minutes: parsed.data.runtimeMinutes ?? null,
      episode_count: parsed.data.episodeCount ?? null,
      genres: parsed.data.genres as Json,
      raw_metadata: (parsed.data.rawMetadata ?? null) as Json,
      status: "pending",
      notify_episodes: notifyEpisodes,
    },
    { onConflict: "user_id,source,source_id,kind" },
  );

  if (error) {
    return { ok: false, error: error.message };
  }

  const newBadges = await evaluateAndPersist(supabase, user.id);
  revalidatePath("/library");
  return { ok: true, newBadges };
}

/**
 * Updates the watch status of a library item owned by the current user.
 * RLS ensures only the owner can mutate.
 */
export async function updateLibraryStatus(
  id: string,
  status: MediaStatus,
): Promise<LibraryActionResultWith<Database["public"]["Tables"]["media_items"]["Row"]>> {
  const parsedId = idSchema.safeParse(id);
  const parsedStatus = statusSchema.safeParse(status);
  if (!parsedId.success || !parsedStatus.success) {
    return { ok: false, error: "Datos inválidos" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Inicia sesión primero" };
  }

  // Stop pestering about a show the user finished or abandoned. Other statuses
  // leave the flag untouched (add-time detection / the manual toggle own it).
  const patch: { status: MediaStatus; notify_episodes?: boolean } = { status: parsedStatus.data };
  if (parsedStatus.data === "watched" || parsedStatus.data === "dropped") {
    patch.notify_episodes = false;
  }

  const { data: updatedItem, error } = await supabase
    .from("media_items")
    .update(patch)
    .eq("id", parsedId.data)
    .select("*")
    .single();

  if (error || !updatedItem) {
    return { ok: false, error: error?.message ?? "Error al actualizar el estado" };
  }

  const newBadges = await evaluateAndPersist(supabase, user.id);
  revalidatePath("/library");
  return { ok: true, data: updatedItem, newBadges };
}

/**
 * Toggles per-title new-episode notifications. The new-episode cron only checks
 * items with this flag on, so this is the single switch the user controls from
 * the detail page.
 */
export async function setNotifyEpisodes(
  id: string,
  enabled: boolean,
): Promise<LibraryActionResult> {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) {
    return { ok: false, error: "Datos inválidos" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Inicia sesión primero" };
  }

  const { error } = await supabase
    .from("media_items")
    .update({ notify_episodes: enabled })
    .eq("id", parsedId.data);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/library/${parsedId.data}`);
  return { ok: true };
}

/**
 * Removes a library item (and its watch_entries via FK cascade).
 */
export async function removeFromLibrary(id: string): Promise<LibraryActionResult> {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) {
    return { ok: false, error: "Datos inválidos" };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("media_items").delete().eq("id", parsedId.data);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/library");
  return { ok: true };
}

/**
 * Adds a watch_entry (a viewing record) for a media_item owned by the user.
 * If the item is currently "pending", auto-bumps it to "watching" on first entry.
 */
export async function addWatchEntry(
  input: WatchEntryInput,
): Promise<LibraryActionResultWith<{ id: string }>> {
  const parsed = watchEntrySchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos inválidos al registrar visualización" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Inicia sesión primero" };
  }

  const { data: inserted, error } = await supabase
    .from("watch_entries")
    .insert({
      user_id: user.id,
      media_item_id: parsed.data.mediaItemId,
      watched_on: parsed.data.watchedOn,
      rating: parsed.data.rating ?? null,
      platform: parsed.data.platform ?? null,
      notes: parsed.data.notes ?? null,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return { ok: false, error: error?.message ?? "No pudimos guardar la visualización" };
  }

  // Bump status: "pending" → "watching" if this is the first entry.
  await supabase
    .from("media_items")
    .update({ status: "watching" })
    .eq("id", parsed.data.mediaItemId)
    .eq("status", "pending");

  const newBadges = await evaluateAndPersist(supabase, user.id);
  revalidatePath(`/library/${parsed.data.mediaItemId}`);
  revalidatePath("/library");
  revalidatePath("/month");
  return { ok: true, data: { id: inserted.id }, newBadges };
}

/**
 * Removes a watch_entry by id.
 */
export async function removeWatchEntry(
  id: string,
  mediaItemId: string,
): Promise<LibraryActionResult> {
  const parsedId = idSchema.safeParse(id);
  const parsedMediaId = idSchema.safeParse(mediaItemId);
  if (!parsedId.success || !parsedMediaId.success) {
    return { ok: false, error: "Datos inválidos" };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("watch_entries").delete().eq("id", parsedId.data);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath(`/library/${parsedMediaId.data}`);
  revalidatePath("/month");
  return { ok: true };
}

const seasonSchema = z.object({
  mediaItemId: z.string().uuid(),
  seasonNumber: z.number().int().min(0).max(1000),
});

const loadSeasonEpisodesSchema = z.object({
  tvId: z.string().regex(/^\d+$/),
  seasonNumber: z.number().int().min(0).max(1000),
});

const tvSeasonEpisodeProgressSchema = z.object({
  mediaItemId: z.string().uuid(),
  seasonNumber: z.number().int().min(1).max(1000),
  watchedCount: z.number().int().min(0).max(5000),
  seasonTotalEpisodes: z.number().int().min(0).max(5000),
});

/**
 * Lazy-loads TMDB episode metadata for a single TV season on demand so
 * initial detail-page SSR doesn't issue extra requests for every season.
 */
export async function loadSeasonEpisodesAction(input: {
  tvId: string;
  seasonNumber: number;
}): Promise<LibraryActionResultWith<SeasonEpisodeItem[]>> {
  const parsed = loadSeasonEpisodesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  try {
    const episodes = await getTmdbSeasonEpisodes(parsed.data.tvId, parsed.data.seasonNumber);
    return { ok: true, data: episodes };
  } catch {
    return { ok: false, error: "No pudimos cargar los episodios" };
  }
}

/**
 * Updates how many episodes the user has watched inside a single TMDB TV
 * season ("Visto hasta aquí"), persists `raw_metadata.season_progress`, keeps
 * `watch_entries.season_number` synced when a whole season finishes or is
 * rolled back, and updates overall `episodes_watched` and `status`.
 */
export async function setTvSeasonEpisodeProgress(input: {
  mediaItemId: string;
  seasonNumber: number;
  watchedCount: number;
  seasonTotalEpisodes: number;
}): Promise<
  LibraryActionResultWith<{
    seasonWatchedCount: number;
    totalWatchedEpisodes: number;
    status: MediaStatus;
  }>
> {
  const parsed = tvSeasonEpisodeProgressSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Inicia sesión primero" };

  const { data: item, error: readError } = await supabase
    .from("media_items")
    .select("id, source, source_id, kind, status, episode_count, raw_metadata")
    .eq("id", parsed.data.mediaItemId)
    .maybeSingle();

  if (readError) return { ok: false, error: readError.message };
  if (!item) return { ok: false, error: "No encontrado" };
  if (item.source !== "tmdb" || item.kind !== "tv") {
    return { ok: false, error: "Solo disponible para series TMDB" };
  }

  const [{ data: existingEntries }, seasons] = await Promise.all([
    supabase
      .from("watch_entries")
      .select("season_number")
      .eq("media_item_id", item.id)
      .not("season_number", "is", null),
    getTmdbTvSeasons(item.source_id),
  ]);

  const seasonFromTmdb = seasons?.find((s) => s.season_number === parsed.data.seasonNumber);
  const seasonCap =
    parsed.data.seasonTotalEpisodes > 0
      ? parsed.data.seasonTotalEpisodes
      : (seasonFromTmdb?.episode_count ?? 0);
  const clamped =
    seasonCap > 0 ? Math.min(parsed.data.watchedCount, seasonCap) : parsed.data.watchedCount;

  const watchedSeasonNumbers = new Set<number>(
    (existingEntries ?? []).map((r) => r.season_number).filter((n): n is number => n !== null),
  );

  const isSeasonComplete = seasonCap > 0 ? clamped >= seasonCap : clamped > 0;
  if (isSeasonComplete) {
    if (!watchedSeasonNumbers.has(parsed.data.seasonNumber)) {
      const today = new Date().toISOString().slice(0, 10);
      const { error: insertErr } = await supabase.from("watch_entries").insert({
        user_id: user.id,
        media_item_id: item.id,
        watched_on: today,
        season_number: parsed.data.seasonNumber,
      });
      if (insertErr) return { ok: false, error: insertErr.message };
      watchedSeasonNumbers.add(parsed.data.seasonNumber);
    }
  } else if (watchedSeasonNumbers.has(parsed.data.seasonNumber)) {
    const { error: deleteErr } = await supabase
      .from("watch_entries")
      .delete()
      .eq("media_item_id", item.id)
      .eq("season_number", parsed.data.seasonNumber);
    if (deleteErr) return { ok: false, error: deleteErr.message };
    watchedSeasonNumbers.delete(parsed.data.seasonNumber);
  }

  const seasonProgress = readSeasonProgressMap(item.raw_metadata);
  if (clamped > 0) {
    seasonProgress[String(parsed.data.seasonNumber)] = clamped;
  } else {
    delete seasonProgress[String(parsed.data.seasonNumber)];
  }
  const nextRawMeta = writeSeasonProgressToMetadata(item.raw_metadata, seasonProgress);

  const { totalEpisodes, watchedEpisodes, allSeasonsComplete } = computeTvTotalProgress({
    seasons:
      seasons && seasons.length > 0
        ? seasons
        : [{ season_number: parsed.data.seasonNumber, episode_count: seasonCap }],
    watchedSeasonNumbers,
    seasonProgress,
  });

  const prevStatus = item.status as MediaStatus;
  let nextStatus: MediaStatus = prevStatus;
  if (prevStatus !== "dropped") {
    if (watchedEpisodes === 0 && watchedSeasonNumbers.size === 0) nextStatus = "pending";
    else if (allSeasonsComplete) nextStatus = "watched";
    else nextStatus = "watching";
  }

  const updatePayload: Database["public"]["Tables"]["media_items"]["Update"] = {
    raw_metadata: nextRawMeta as Json,
    episodes_watched: watchedEpisodes,
    status: nextStatus,
  };
  if (totalEpisodes > 0) {
    updatePayload.episode_count = totalEpisodes;
  }
  if (nextStatus === "watched") {
    updatePayload.notify_episodes = false;
  }

  const { error: updateError } = await supabase
    .from("media_items")
    .update(updatePayload)
    .eq("id", item.id);
  if (updateError) return { ok: false, error: updateError.message };

  const newBadges = await evaluateAndPersist(supabase, user.id);
  revalidatePath(`/library/${item.id}`);
  revalidatePath("/library");
  revalidatePath("/month");
  return {
    ok: true,
    data: {
      seasonWatchedCount: clamped,
      totalWatchedEpisodes: watchedEpisodes,
      status: nextStatus,
    },
    newBadges,
  };
}

/**
 * Marks a season as watched by inserting a watch_entry tagged with
 * `season_number`. Idempotent: if the same (media, season) pair already has
 * an entry it is left alone and we report success — the UI is "is the season
 * checked or not", not "how many times have you watched it".
 *
 * Auto-bumps the parent media_item to "watching" if it was still "pending".
 */
export async function markSeasonWatched(input: {
  mediaItemId: string;
  seasonNumber: number;
}): Promise<LibraryActionResult> {
  const parsed = seasonSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Inicia sesión primero" };

  const { data: existing } = await supabase
    .from("watch_entries")
    .select("id")
    .eq("media_item_id", parsed.data.mediaItemId)
    .eq("season_number", parsed.data.seasonNumber)
    .limit(1)
    .maybeSingle();

  if (!existing) {
    const today = new Date().toISOString().slice(0, 10);
    const { error } = await supabase.from("watch_entries").insert({
      user_id: user.id,
      media_item_id: parsed.data.mediaItemId,
      watched_on: today,
      season_number: parsed.data.seasonNumber,
    });
    if (error) return { ok: false, error: error.message };

    await supabase
      .from("media_items")
      .update({ status: "watching" })
      .eq("id", parsed.data.mediaItemId)
      .eq("status", "pending");
  }

  const newBadges = await evaluateAndPersist(supabase, user.id);
  revalidatePath(`/library/${parsed.data.mediaItemId}`);
  revalidatePath("/library");
  revalidatePath("/month");
  return { ok: true, newBadges };
}

/**
 * Removes ALL watch_entries for a given (media, season) pair and clears any
 * partial per-episode progress stored for that season.
 */
export async function unmarkSeasonWatched(input: {
  mediaItemId: string;
  seasonNumber: number;
}): Promise<LibraryActionResult> {
  const parsed = seasonSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  const supabase = await createClient();
  const { error } = await supabase
    .from("watch_entries")
    .delete()
    .eq("media_item_id", parsed.data.mediaItemId)
    .eq("season_number", parsed.data.seasonNumber);

  if (error) return { ok: false, error: error.message };

  const { data: item } = await supabase
    .from("media_items")
    .select("source_id, raw_metadata")
    .eq("id", parsed.data.mediaItemId)
    .maybeSingle();

  if (item) {
    const seasonProgress = readSeasonProgressMap(item.raw_metadata);
    delete seasonProgress[String(parsed.data.seasonNumber)];
    const nextRawMeta = writeSeasonProgressToMetadata(item.raw_metadata, seasonProgress);
    const [{ data: remainingEntries }, seasons] = await Promise.all([
      supabase
        .from("watch_entries")
        .select("season_number")
        .eq("media_item_id", parsed.data.mediaItemId)
        .not("season_number", "is", null),
      getTmdbTvSeasons(item.source_id),
    ]);
    const watchedSet = new Set<number>(
      (remainingEntries ?? []).map((r) => r.season_number).filter((n): n is number => n !== null),
    );
    const { watchedEpisodes } = computeTvTotalProgress({
      seasons: seasons ?? [],
      watchedSeasonNumbers: watchedSet,
      seasonProgress,
    });
    await supabase
      .from("media_items")
      .update({ raw_metadata: nextRawMeta as Json, episodes_watched: watchedEpisodes })
      .eq("id", parsed.data.mediaItemId);
  }

  revalidatePath(`/library/${parsed.data.mediaItemId}`);
  revalidatePath("/library");
  revalidatePath("/month");
  return { ok: true };
}

/**
 * Sets how many episodes of an anime the user has watched. Anime-only: TV uses
 * per-season tracking and movies have no episodes. Clamps to [0, episode_count]
 * when the total is known; auto-manages status (0 → pending, total → watched,
 * otherwise watching) but never clobbers a manual "dropped". On completion it
 * inserts exactly ONE watch_entry (if none exists) so the anime shows up once in
 * stats/activity — they count watch_entries. Decrementing below the total leaves
 * that completion entry in place: the user did watch it, and removing it would
 * corrupt streak history.
 */
export async function setEpisodesWatched(
  input: SetEpisodesWatchedInput,
): Promise<LibraryActionResultWith<{ episodesWatched: number; status: MediaStatus }>> {
  const parsed = setEpisodesWatchedSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Inicia sesión primero" };

  const { data: item, error: readError } = await supabase
    .from("media_items")
    .select("kind, episode_count, status")
    .eq("id", parsed.data.mediaItemId)
    .maybeSingle();
  if (readError) return { ok: false, error: readError.message };
  if (!item) return { ok: false, error: "No encontrado" };
  if (item.kind !== "anime") return { ok: false, error: "Solo disponible para anime" };

  const total = item.episode_count;
  const next = total != null ? Math.min(parsed.data.count, total) : parsed.data.count;

  const prevStatus = item.status as MediaStatus;
  let nextStatus: MediaStatus = prevStatus;
  if (prevStatus !== "dropped") {
    if (next === 0) nextStatus = "pending";
    else if (total != null && next === total) nextStatus = "watched";
    else nextStatus = "watching";
  }

  const { error: updateError } = await supabase
    .from("media_items")
    .update({ episodes_watched: next, status: nextStatus })
    .eq("id", parsed.data.mediaItemId);
  if (updateError) return { ok: false, error: updateError.message };

  if (nextStatus === "watched" && prevStatus !== "watched") {
    const { data: existing } = await supabase
      .from("watch_entries")
      .select("id")
      .eq("media_item_id", parsed.data.mediaItemId)
      .limit(1)
      .maybeSingle();
    if (!existing) {
      const today = new Date().toISOString().slice(0, 10);
      await supabase.from("watch_entries").insert({
        user_id: user.id,
        media_item_id: parsed.data.mediaItemId,
        watched_on: today,
      });
    }
  }

  const newBadges = await evaluateAndPersist(supabase, user.id);
  revalidatePath(`/library/${parsed.data.mediaItemId}`);
  revalidatePath("/library");
  revalidatePath("/month");
  return { ok: true, data: { episodesWatched: next, status: nextStatus }, newBadges };
}

type MediaItemRow = Database["public"]["Tables"]["media_items"]["Row"];

/**
 * Picks a random pending media item from the current user's library.
 * Used by the "¿Qué veo hoy?" / "What should I watch?" feature on /library.
 *
 * Pool size is small in practice (user's pending list), so we fetch all
 * candidate rows and pick one client-side rather than relying on a
 * Postgres function. Pass `excludeId` to avoid re-suggesting the same
 * title when the user re-rolls.
 */
export async function pickRandomPendingMediaItem(
  excludeId?: string,
): Promise<{ ok: true; item: MediaItemRow | null } | { ok: false; error: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Inicia sesión primero" };

  let query = supabase
    .from("media_items")
    .select("*")
    .eq("user_id", user.id)
    .eq("status", "pending");

  if (excludeId) {
    const parsedExclude = idSchema.safeParse(excludeId);
    if (parsedExclude.success) {
      query = query.neq("id", parsedExclude.data);
    }
  }

  const { data, error } = await query;
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: true, item: null };

  const picked = data[Math.floor(Math.random() * data.length)] ?? null;
  return { ok: true, item: picked };
}

/** Anime providers we prefer when AniList lists several (in priority order). */
const PREFERRED_ANIME_PROVIDERS = ["crunchyroll", "netflix", "amazon prime video", "disney plus"];

/**
 * Maps a streaming-provider name to a deep search URL on that platform's own
 * site, or null when we have no reliable URL pattern for it. Returning null
 * lets the caller fall back to a "where to watch" listing instead of guessing
 * a URL that would land nowhere useful.
 *
 * Substring matching is intentional: TMDB/Jikan report names like "Amazon
 * Prime Video" or "Disney Plus", and Star+ merged into Disney+ in Latin
 * America so both resolve to Disney+.
 */
function platformSearchUrl(providerName: string, title: string): string | null {
  const name = providerName.toLowerCase();
  const q = encodeURIComponent(title);
  if (name.includes("netflix")) return `https://www.netflix.com/search?q=${q}`;
  if (name.includes("prime") || name.includes("amazon"))
    return `https://www.primevideo.com/search?phrase=${q}`;
  if (name.includes("disney") || name.includes("star"))
    return `https://www.disneyplus.com/search?q=${q}`;
  if (name.includes("max") || name.includes("hbo")) return `https://play.max.com/search?q=${q}`;
  if (name.includes("apple")) return `https://tv.apple.com/search?term=${q}`;
  if (name.includes("crunchyroll")) return `https://www.crunchyroll.com/search?q=${q}`;
  if (name.includes("paramount")) return `https://www.paramountplus.com/search/?query=${q}`;
  return null;
}

/**
 * Resolves the best "watch now" URL for a media item, preferring a direct deep
 * link into the streaming platform. When no platform can be addressed directly
 * we fall back to TMDB's where-to-watch page (accurate, lists every provider)
 * and finally to a JustWatch search — never a plain Google search.
 */
export async function getMediaWatchUrl(id: string): Promise<string> {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) {
    throw new Error("ID inválido");
  }

  const supabase = await createClient();
  const { data: item } = await supabase
    .from("media_items")
    .select("source, source_id, kind, title")
    .eq("id", parsedId.data)
    .single();

  if (!item) {
    throw new Error("Item no encontrado");
  }

  // JustWatch search for Colombia — the last-resort destination that still
  // lists where the title is available, instead of a generic web search.
  const justWatchFallback = `https://www.justwatch.com/co/buscar?q=${encodeURIComponent(item.title)}`;

  if (item.source === "tmdb") {
    try {
      const { getWatchProvidersForTitle } = await import("@/lib/tmdb/discover");
      const providers = await getWatchProvidersForTitle(
        Number.parseInt(item.source_id, 10),
        item.kind as "movie" | "tv",
        "CO",
      );

      if (providers) {
        // Providers come sorted by TMDB display priority. Return the first one
        // we can deep-link into directly rather than only checking flatrate[0].
        for (const p of providers.flatrate) {
          const url = platformSearchUrl(p.provider_name, item.title);
          if (url) return url;
        }
        // No deep-linkable provider, but TMDB's page lists them all with
        // working JustWatch redirects — better than guessing.
        if (providers.link) return providers.link;
      }
    } catch (e) {
      console.warn("[getMediaWatchUrl] Failed to fetch TMDB watch providers:", e);
    }
    return justWatchFallback;
  }

  if (item.source === "anilist") {
    try {
      const entries = await getAnilistStreamingProviders(item.source_id);
      if (entries.length > 0) {
        const preferred = entries.find((p) =>
          PREFERRED_ANIME_PROVIDERS.includes(p.name.toLowerCase()),
        );
        const chosen = preferred ?? entries[0];
        if (chosen?.url) return chosen.url;
      }
    } catch (e) {
      console.warn("[getMediaWatchUrl] Failed to fetch AniList streaming info:", e);
    }
    return justWatchFallback;
  }

  return justWatchFallback;
}
