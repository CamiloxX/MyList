import "server-only";

import { cache } from "react";
import { getAnimeRecommendations } from "@/lib/jikan/discover";
import { createClient } from "@/lib/supabase/server";
import { tmdbFetch } from "@/lib/tmdb/client";
import { getMovieRecommendations, getTvRecommendations } from "@/lib/tmdb/discover";
import { tmdbDiscoverMovieResponseSchema, tmdbDiscoverTvResponseSchema } from "@/lib/tmdb/schemas";
import {
  attachLibraryMatchesToSimilar,
  type MinimalSimilarLibraryRow,
  normalizeAnimeSimilar,
  normalizeTmdbMovieSimilar,
  normalizeTmdbTvSimilar,
} from "./transform";
import type { LibraryMatchStatus, SimilarTitleItem } from "./types";

async function fetchUserLibraryRows(): Promise<MinimalSimilarLibraryRow[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("media_items")
      .select("id, source, source_id, kind, status");
    if (error || !data) return [];
    return data.map((row) => ({
      id: row.id,
      source: row.source,
      source_id: row.source_id,
      kind: row.kind,
      status: row.status as LibraryMatchStatus,
    }));
  } catch {
    return [];
  }
}

async function fetchTmdbMovieSimilarFallback(movieId: number) {
  const raw = await tmdbFetch<unknown>(`/movie/${movieId}/similar`, { revalidate: 21600 });
  const parsed = tmdbDiscoverMovieResponseSchema.safeParse(raw);
  return parsed.success
    ? parsed.data.results.map((row) => ({ ...row, media_type: "movie" as const }))
    : [];
}

async function fetchTmdbTvSimilarFallback(tvId: number) {
  const raw = await tmdbFetch<unknown>(`/tv/${tvId}/similar`, { revalidate: 21600 });
  const parsed = tmdbDiscoverTvResponseSchema.safeParse(raw);
  return parsed.success
    ? parsed.data.results.map((row) => ({ ...row, media_type: "tv" as const }))
    : [];
}

const loadSimilarTitles = cache(
  async (source: string, kind: string, sourceId: string): Promise<SimilarTitleItem[]> => {
    const idNum = Number.parseInt(sourceId, 10);
    if (!Number.isFinite(idNum) || idNum <= 0) return [];

    try {
      const [rawItems, libraryRows] = await Promise.all([
        (async (): Promise<SimilarTitleItem[]> => {
          if (source === "tmdb" && kind === "movie") {
            let movies = await getMovieRecommendations(idNum).catch(() => []);
            if (movies.length === 0) {
              movies = await fetchTmdbMovieSimilarFallback(idNum).catch(() => []);
            }
            return normalizeTmdbMovieSimilar(movies, sourceId);
          }

          if (source === "tmdb" && kind === "tv") {
            let shows = await getTvRecommendations(idNum).catch(() => []);
            if (shows.length === 0) {
              shows = await fetchTmdbTvSimilarFallback(idNum).catch(() => []);
            }
            return normalizeTmdbTvSimilar(shows, sourceId);
          }

          if (source === "anilist" && kind === "anime") {
            const animes = await getAnimeRecommendations(idNum).catch(() => []);
            return normalizeAnimeSimilar(animes, sourceId);
          }

          return [];
        })(),
        fetchUserLibraryRows(),
      ]);

      if (rawItems.length === 0) return [];
      return attachLibraryMatchesToSimilar(rawItems, libraryRows);
    } catch (error) {
      console.warn("[similar] failed loading similar titles:", error);
      return [];
    }
  },
);

/**
 * Loads recommended / similar titles for a TMDB movie/TV show or AniList anime,
 * enriched with the user's library status so cards open either `/library/[id]`
 * or `/library/title/...`. Deduplicated per RSC render via `React.cache`.
 */
export async function getSimilarTitles(
  source: string,
  kind: string,
  sourceId: string,
): Promise<SimilarTitleItem[]> {
  return loadSimilarTitles(source, kind, sourceId);
}
