import "server-only";

import { z } from "zod";
import type { AddToLibraryInput } from "@/features/library/schemas";
import type { AiringStatus } from "@/lib/airing-status";
import { getAnilistBanner } from "@/lib/anilist/banner";
import { getAnilistNextEpisode } from "@/lib/anilist/next-episode";
import { isValidIsoCalendarDate } from "@/lib/dates";
import { getJikanAiringStatus } from "@/lib/jikan/airing";
import { getJikanAnimeById } from "@/lib/jikan/anime";
import {
  jikanDurationMinutes,
  jikanOriginalTitle,
  jikanPoster,
  jikanTitle,
} from "@/lib/jikan/search";
import { getJikanTrailer } from "@/lib/jikan/videos";
import type { OmdbRatings } from "@/lib/omdb/schemas";
import { tmdbFetch } from "@/lib/tmdb/client";
import { getWatchProvidersForTitle } from "@/lib/tmdb/discover";
import { tmdbImage } from "@/lib/tmdb/images";
import { getTmdbTvAiringStatus, getTmdbTvNextEpisode, type TmdbSeason } from "@/lib/tmdb/tv";
import { getTmdbTrailer } from "@/lib/tmdb/videos";
import { type DetailProviders, type NextEpisodeInfo, resolveAnimeStreaming } from "./detail-data";
import { fetchTitleRatings } from "./ratings";

/** Validates that `(source, kind)` is a supported pair and `sourceId` is a positive integer string. */
export function isValidTitleTarget(source: string, kind: string, sourceId: string): boolean {
  if (!/^\d+$/.test(sourceId)) return false;
  const num = Number.parseInt(sourceId, 10);
  if (!Number.isFinite(num) || num <= 0) return false;
  if (source === "tmdb") return kind === "movie" || kind === "tv";
  if (source === "anilist") return kind === "anime";
  return false;
}

/**
 * Normalized title data for the "not yet in your library" preview page. Carries
 * both the fields the hero/detail render needs and a ready-to-use add payload so
 * the AddToLibraryButton can drop the title into the library with one click.
 */
export type TitlePreview = {
  source: "tmdb" | "anilist";
  kind: "movie" | "tv" | "anime";
  sourceId: string;
  title: string;
  originalTitle: string | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  year: number | null;
  score: string | null;
  runtimeMinutes: number | null;
  seasonCount: number | null;
  seasons: TmdbSeason[];
  episodeCount: number | null;
  genreNames: string[];
  synopsis: string | null;
  /** Spread straight into <AddToLibraryButton />. */
  addPayload: AddToLibraryInput;
  trailer: { youtubeKey: string } | null;
  airing: AiringStatus;
  ratings: OmdbRatings | null;
  providers: DetailProviders;
  nextEpisode: NextEpisodeInfo | null;
};

/** The metadata half of a preview, before trailer/airing/ratings/providers are attached. */
type BaseTitlePreview = Omit<
  TitlePreview,
  "trailer" | "airing" | "ratings" | "providers" | "nextEpisode"
>;

const tmdbGenre = z.object({ id: z.number(), name: z.string() });

const tmdbSeasonSchema = z.object({
  id: z.number(),
  season_number: z.number(),
  name: z.string(),
  overview: z.string().nullable().optional(),
  episode_count: z.number().nullable().optional(),
  air_date: z.string().nullable().optional(),
  poster_path: z.string().nullable().optional(),
});

const tmdbMovieDetailSchema = z.object({
  id: z.number(),
  title: z.string(),
  original_title: z.string().nullable().optional(),
  overview: z.string().nullable().optional(),
  poster_path: z.string().nullable().optional(),
  backdrop_path: z.string().nullable().optional(),
  release_date: z.string().nullable().optional(),
  vote_average: z.number().nullable().optional(),
  runtime: z.number().nullable().optional(),
  genres: z.array(tmdbGenre).default([]),
});

const tmdbTvDetailSchema = z.object({
  id: z.number(),
  name: z.string(),
  original_name: z.string().nullable().optional(),
  overview: z.string().nullable().optional(),
  poster_path: z.string().nullable().optional(),
  backdrop_path: z.string().nullable().optional(),
  first_air_date: z.string().nullable().optional(),
  vote_average: z.number().nullable().optional(),
  number_of_seasons: z.number().nullable().optional(),
  number_of_episodes: z.number().nullable().optional(),
  episode_run_time: z.array(z.number()).default([]),
  seasons: z.array(tmdbSeasonSchema).default([]),
  genres: z.array(tmdbGenre).default([]),
});

function yearFromDate(date: string | null | undefined): number | null {
  if (!date) return null;
  const y = Number.parseInt(date.slice(0, 4), 10);
  return Number.isFinite(y) ? y : null;
}

function fmtScore(value: number | null | undefined): string | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value.toFixed(1) : null;
}

function backdrop(path: string | null | undefined): string | null {
  return path ? `https://image.tmdb.org/t/p/w1280${path}` : null;
}

/**
 * Fetches and normalizes a not-yet-added title from its source, plus its
 * trailer, airing state, OMDb ratings, streaming providers and next episode
 * (in parallel). Returns null on invalid target or base failure so the caller
 * can 404 gracefully.
 */
export async function loadTitlePreview(
  source: string,
  kind: string,
  sourceId: string,
): Promise<TitlePreview | null> {
  if (!isValidTitleTarget(source, kind, sourceId)) return null;

  const [base, trailer, airing, ratings, providers, nextEpisode] = await Promise.all([
    loadBase(source, kind, sourceId),
    fetchTrailer(source, kind, sourceId),
    fetchAiring(source, kind, sourceId),
    fetchTitleRatings(source, kind, sourceId),
    fetchProviders(source, kind, sourceId),
    fetchNextEpisode(source, kind, sourceId),
  ]);
  if (!base) return null;

  return { ...base, trailer, airing, ratings, providers, nextEpisode };
}

async function fetchTrailer(
  source: string,
  kind: string,
  sourceId: string,
): Promise<{ youtubeKey: string } | null> {
  try {
    if (source === "tmdb" && (kind === "movie" || kind === "tv")) {
      return await getTmdbTrailer(kind, sourceId);
    }
    if (source === "anilist" && kind === "anime") {
      return await getJikanTrailer(sourceId);
    }
  } catch {
    // Trailer is optional; never break the preview over it.
  }
  return null;
}

async function fetchAiring(source: string, kind: string, sourceId: string): Promise<AiringStatus> {
  try {
    if (source === "tmdb" && kind === "tv") return await getTmdbTvAiringStatus(sourceId);
    if (source === "anilist" && kind === "anime") return await getJikanAiringStatus(sourceId);
  } catch {
    // Fall through to "unknown".
  }
  return "unknown";
}

async function fetchProviders(
  source: string,
  kind: string,
  sourceId: string,
): Promise<DetailProviders> {
  try {
    if (source === "tmdb" && (kind === "movie" || kind === "tv")) {
      const data = await getWatchProvidersForTitle(Number.parseInt(sourceId, 10), kind, "CO");
      return data ? { type: "tmdb", data } : null;
    }
    if (source === "anilist" && kind === "anime") {
      const items = await resolveAnimeStreaming(sourceId);
      return items.length > 0 ? { type: "anime", items } : null;
    }
  } catch {
    // Providers are optional; never break the preview over them.
  }
  return null;
}

async function fetchNextEpisode(
  source: string,
  kind: string,
  sourceId: string,
): Promise<NextEpisodeInfo | null> {
  try {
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
  } catch {
    // Next episode countdown is optional.
  }
  return null;
}

/**
 * Fetches and normalizes the metadata for a not-yet-added title from its source.
 */
async function loadBase(
  source: string,
  kind: string,
  sourceId: string,
): Promise<BaseTitlePreview | null> {
  try {
    if (source === "tmdb" && kind === "movie") {
      const raw = await tmdbFetch<unknown>(`/movie/${sourceId}`, { revalidate: 86400 });
      const m = tmdbMovieDetailSchema.parse(raw);
      const posterUrl = tmdbImage(m.poster_path, "w342");
      return {
        source: "tmdb",
        kind: "movie",
        sourceId,
        title: m.title,
        originalTitle: m.original_title ?? null,
        posterUrl,
        backdropUrl: backdrop(m.backdrop_path),
        year: yearFromDate(m.release_date),
        score: fmtScore(m.vote_average),
        runtimeMinutes: m.runtime ?? null,
        seasonCount: null,
        seasons: [],
        episodeCount: null,
        genreNames: m.genres.map((g) => g.name),
        synopsis: m.overview?.trim() || null,
        addPayload: {
          source: "tmdb",
          sourceId,
          kind: "movie",
          title: m.title,
          originalTitle: m.original_title ?? undefined,
          posterUrl,
          year: yearFromDate(m.release_date),
          runtimeMinutes: m.runtime ?? null,
          episodeCount: null,
          genres: m.genres.map((g) => g.id),
          rawMetadata: raw,
        },
      };
    }

    if (source === "tmdb" && kind === "tv") {
      const raw = await tmdbFetch<unknown>(`/tv/${sourceId}`, { revalidate: 86400 });
      const tv = tmdbTvDetailSchema.parse(raw);
      const posterUrl = tmdbImage(tv.poster_path, "w342");
      const seasons = tv.seasons.filter((s) => s.season_number > 0);
      return {
        source: "tmdb",
        kind: "tv",
        sourceId,
        title: tv.name,
        originalTitle: tv.original_name ?? null,
        posterUrl,
        backdropUrl: backdrop(tv.backdrop_path),
        year: yearFromDate(tv.first_air_date),
        score: fmtScore(tv.vote_average),
        runtimeMinutes: tv.episode_run_time[0] ?? null,
        seasonCount: tv.number_of_seasons ?? (seasons.length > 0 ? seasons.length : null),
        seasons,
        episodeCount: tv.number_of_episodes ?? null,
        genreNames: tv.genres.map((g) => g.name),
        synopsis: tv.overview?.trim() || null,
        addPayload: {
          source: "tmdb",
          sourceId,
          kind: "tv",
          title: tv.name,
          originalTitle: tv.original_name ?? undefined,
          posterUrl,
          year: yearFromDate(tv.first_air_date),
          runtimeMinutes: tv.episode_run_time[0] ?? null,
          episodeCount: tv.number_of_episodes ?? null,
          genres: tv.genres.map((g) => g.id),
          rawMetadata: raw,
        },
      };
    }

    if (source === "anilist" && kind === "anime") {
      const [a, backdropUrl] = await Promise.all([
        getJikanAnimeById(sourceId),
        getAnilistBanner(sourceId),
      ]);
      if (!a) return null;
      const title = jikanTitle(a);
      const posterUrl = jikanPoster(a);
      const runtimeMinutes = jikanDurationMinutes(a);
      return {
        source: "anilist",
        kind: "anime",
        sourceId,
        title,
        originalTitle: jikanOriginalTitle(a) ?? null,
        posterUrl,
        backdropUrl,
        year: a.year ?? null,
        score: fmtScore(a.score),
        runtimeMinutes,
        seasonCount: null,
        seasons: [],
        episodeCount: a.episodes ?? null,
        genreNames: a.genres.map((g) => g.name),
        synopsis: a.synopsis?.trim() || null,
        addPayload: {
          source: "anilist",
          sourceId,
          kind: "anime",
          title,
          originalTitle: jikanOriginalTitle(a) ?? undefined,
          posterUrl,
          year: a.year ?? null,
          runtimeMinutes,
          episodeCount: a.episodes ?? null,
          genres: a.genres.map((g) => g.name),
          rawMetadata: a,
        },
      };
    }

    return null;
  } catch (error) {
    console.warn("[library-v2] loadTitlePreview failed:", error);
    return null;
  }
}
