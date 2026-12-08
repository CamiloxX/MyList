import "server-only";

import { z } from "zod";
import { getTitleBadges } from "@/features/badges/queries";
import type { BadgeWithStatus } from "@/features/badges/types";
import { resolveMediaWatchUrl } from "@/features/library/actions";
import { getListsForItem } from "@/features/lists/queries";
import type { AiringStatus } from "@/lib/airing-status";
import { getAnilistBanner } from "@/lib/anilist/banner";
import { getAnilistNextEpisode } from "@/lib/anilist/next-episode";
import { isValidIsoCalendarDate } from "@/lib/dates";
import { getJikanAiringStatus } from "@/lib/jikan/airing";
import { getJikanTrailer } from "@/lib/jikan/videos";
import type { OmdbRatings } from "@/lib/omdb/schemas";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { tmdbFetch } from "@/lib/tmdb/client";
import type { WatchProvidersForTitle } from "@/lib/tmdb/discover";
import { getTmdbTvAiringStatus, getTmdbTvNextEpisode } from "@/lib/tmdb/tv";
import { getTmdbTrailer } from "@/lib/tmdb/videos";
import type { Database } from "@/types/database";
import { fetchTitleRatings } from "./ratings";

type MediaItem = Database["public"]["Tables"]["media_items"]["Row"];
type WatchEntry = {
  id: string;
  watched_on: string;
  rating: number | null;
  platform: string | null;
  notes: string | null;
  season_number: number | null;
};

export type AnimeStreamingItem = {
  name: string;
  url: string;
  iconUrl: string | null;
  color?: string | null;
};

export type DetailProviders =
  | { type: "tmdb"; data: WatchProvidersForTitle }
  | { type: "anime"; items: AnimeStreamingItem[] }
  | null;

export type NextEpisodeInfo = {
  seasonNumber: number | null;
  episodeNumber: number | null;
  airDateIso: string | null;
  hasExactTime: boolean;
};

export type SeriesDetailData = {
  item: MediaItem;
  entries: WatchEntry[];
  watchUrl: string | null;
  trailer: { youtubeKey: string } | null;
  providers: DetailProviders;
  airing: AiringStatus;
  nextEpisode: NextEpisodeInfo | null;
  lists: Awaited<ReturnType<typeof getListsForItem>>;
  ratings: OmdbRatings | null;
  titleBadges: BadgeWithStatus[];
  genreNames: string[];
  backdropUrl: string | null;
};

const uuidSchema = z.string().uuid();

/**
 * Loads everything the desktop detail view needs for one library item in a
 * single parallel fan-out, avoiding duplicate provider/DB lookups and
 * sequential waterfalls. Returns null for invalid UUIDs or missing items.
 */
export async function loadSeriesDetail(id: string): Promise<SeriesDetailData | null> {
  if (!uuidSchema.safeParse(id).success) return null;

  const supabase = await createClient();
  const { data: item } = await supabase.from("media_items").select("*").eq("id", id).maybeSingle();
  if (!item) return null;

  const [
    entries,
    trailer,
    providers,
    airing,
    nextEpisode,
    lists,
    ratings,
    titleBadges,
    genreNames,
    backdropUrl,
  ] = await Promise.all([
    fetchAllRows<WatchEntry>(
      (from, to) =>
        supabase
          .from("watch_entries")
          .select("id, watched_on, rating, platform, notes, season_number")
          .eq("media_item_id", id)
          .order("watched_on", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to) as unknown as PromiseLike<{
          data: WatchEntry[] | null;
          error: { message: string } | null;
        }>,
    ).catch(() => [] as WatchEntry[]),
    fetchTrailerFor(item.source, item.kind, item.source_id),
    fetchWatchProviders(item.source, item.kind, item.source_id),
    fetchAiringStatus(item.source, item.kind, item.source_id),
    fetchNextEpisode(item.source, item.kind, item.source_id),
    getListsForItem(item.id),
    fetchTitleRatings(item.source, item.kind, item.source_id),
    getTitleBadges(item),
    resolveGenreNames(item),
    getBackdropUrl(item),
  ]);

  const watchUrl = await resolveMediaWatchUrl(item, providers).catch(() => null);

  return {
    item,
    entries,
    watchUrl,
    trailer,
    providers,
    airing,
    nextEpisode,
    lists,
    ratings,
    titleBadges,
    genreNames,
    backdropUrl,
  };
}

/** Wide 16:9 key-art for the hero. TMDB titles store a `backdrop_path` in
 *  raw_metadata at add-time; anime (Jikan) has none, so this returns null and
 *  the hero falls back to the blurred poster. No extra network call. */
const tmdbBackdropSchema = z.object({ backdrop_path: z.string().nullable().optional() });

async function fetchTmdbBackdropPath(kind: "movie" | "tv", id: string): Promise<string | null> {
  if (!/^\d+$/.test(id)) return null;
  try {
    const raw = await tmdbFetch<unknown>(`/${kind}/${id}`, { revalidate: 86400 });
    return tmdbBackdropSchema.parse(raw).backdrop_path ?? null;
  } catch (error) {
    console.warn("[library-v2] backdrop fetch failed:", error);
    return null;
  }
}

/**
 * Wide key-art for the hero. TMDB titles use `backdrop_path` (from raw_metadata,
 * or a cached lookup for older rows that lacked it); anime uses AniList's wide
 * `bannerImage`. Null → the hero falls back to the blurred poster.
 */
export async function getBackdropUrl(item: MediaItem): Promise<string | null> {
  const raw = item.raw_metadata as Record<string, unknown> | null;
  const stored =
    raw && typeof raw.backdrop_path === "string" && raw.backdrop_path ? raw.backdrop_path : null;
  if (stored) return `https://image.tmdb.org/t/p/w1280${stored}`;

  if (item.source === "tmdb" && (item.kind === "movie" || item.kind === "tv")) {
    const path = await fetchTmdbBackdropPath(item.kind, item.source_id);
    return path ? `https://image.tmdb.org/t/p/w1280${path}` : null;
  }
  if (item.source === "anilist" && item.kind === "anime") {
    return getAnilistBanner(item.source_id);
  }
  return null;
}

/** Synopsis text stored in raw_metadata at add-time (TMDB `overview` / Jikan
 *  `synopsis`). No extra network call. */
export function getSynopsis(item: MediaItem): string | null {
  const raw = item.raw_metadata as Record<string, unknown> | null;
  if (!raw) return null;
  const value = typeof raw.overview === "string" ? raw.overview : raw.synopsis;
  const text = typeof value === "string" ? value.trim() : "";
  return text.length > 0 ? text : null;
}

/** Source rating stored in raw_metadata (TMDB `vote_average` 0-10 / Jikan
 *  `score` 0-10). Returns a one-decimal string or null. */
export function getSourceScore(item: MediaItem): string | null {
  const raw = item.raw_metadata as Record<string, unknown> | null;
  if (!raw) return null;
  const value = typeof raw.vote_average === "number" ? raw.vote_average : raw.score;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value.toFixed(1) : null;
}

/** Resolves the stored genre ids/names into display labels. Anime genres are
 *  already names; TMDB genres are numeric ids resolved via the cached catalog. */
export async function resolveGenreNames(item: MediaItem): Promise<string[]> {
  const genres = Array.isArray(item.genres) ? item.genres : [];
  if (genres.length === 0) return [];
  if (item.kind === "anime") {
    return genres.filter((g): g is string => typeof g === "string").slice(0, 4);
  }
  const ids = genres.filter((g): g is number => typeof g === "number");
  if (ids.length === 0) return [];
  const { getMovieGenres, getTvGenres } = await import("@/lib/tmdb/discover");
  const catalog = await (item.kind === "movie" ? getMovieGenres() : getTvGenres()).catch(() => []);
  const names = new Map(catalog.map((g) => [g.id, g.name]));
  return ids
    .map((id) => names.get(id))
    .filter((n): n is string => typeof n === "string")
    .slice(0, 4);
}

async function fetchTrailerFor(
  source: string,
  kind: string,
  sourceId: string,
): Promise<{ youtubeKey: string } | null> {
  if (source === "tmdb" && (kind === "movie" || kind === "tv")) {
    return getTmdbTrailer(kind, sourceId);
  }
  if (source === "anilist" && kind === "anime") {
    return getJikanTrailer(sourceId);
  }
  return null;
}

async function fetchWatchProviders(
  source: string,
  kind: string,
  sourceId: string,
): Promise<DetailProviders> {
  if (source === "tmdb" && (kind === "movie" || kind === "tv")) {
    const numericId = Number.parseInt(sourceId, 10);
    if (!Number.isFinite(numericId) || numericId <= 0) return null;
    const { getWatchProvidersForTitle } = await import("@/lib/tmdb/discover");
    const data = await getWatchProvidersForTitle(numericId, kind, "CO").catch(() => null);
    return data ? { type: "tmdb", data } : null;
  }
  if (source === "anilist" && kind === "anime") {
    const items = await resolveAnimeStreaming(sourceId);
    if (items.length > 0) return { type: "anime", items };
  }
  return null;
}

/**
 * Streaming providers for an anime, with logos when available, via AniList's
 * `externalLinks`. Returns an empty array when unavailable.
 */
export async function resolveAnimeStreaming(malId: string): Promise<AnimeStreamingItem[]> {
  const { getAnilistStreamingProviders } = await import("@/lib/anilist/streaming");
  return getAnilistStreamingProviders(malId);
}

async function fetchAiringStatus(
  source: string,
  kind: string,
  sourceId: string,
): Promise<AiringStatus> {
  if (source === "tmdb" && kind === "tv") return getTmdbTvAiringStatus(sourceId);
  if (source === "anilist" && kind === "anime") return getJikanAiringStatus(sourceId);
  return "unknown";
}

async function fetchNextEpisode(
  source: string,
  kind: string,
  sourceId: string,
): Promise<NextEpisodeInfo | null> {
  if (source === "tmdb" && kind === "tv") {
    const ep = await getTmdbTvNextEpisode(sourceId);
    if (!ep?.airDate || !isValidIsoCalendarDate(ep.airDate)) return null;
    return {
      seasonNumber: ep.seasonNumber,
      episodeNumber: ep.episodeNumber,
      airDateIso: `${ep.airDate}T12:00:00Z`,
      hasExactTime: false,
    };
  }
  if (source === "anilist" && kind === "anime") {
    const ep = await getAnilistNextEpisode(sourceId);
    if (!ep || !Number.isFinite(ep.airingAt)) return null;
    const date = new Date(ep.airingAt * 1000);
    if (Number.isNaN(date.getTime())) return null;
    return {
      seasonNumber: null,
      episodeNumber: ep.episode,
      airDateIso: date.toISOString(),
      hasExactTime: true,
    };
  }
  return null;
}
