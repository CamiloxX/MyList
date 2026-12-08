import "server-only";

import { tmdbFetch } from "./client";
import { type TmdbSearchResult, tmdbMultiResponseSchema } from "./schemas";

export type { TmdbSearchResult } from "./schemas";

/**
 * Search TMDB for movies and TV shows by free-text query.
 * Filters out person results.
 *
 * Fires two parallel searches (es-ES + en-US) so titles match regardless of
 * which localization the user types. Spanish results keep their original
 * ranking; English-only hits are appended after, deduped by media_type+id.
 */
export async function searchTmdb(query: string, page = 1): Promise<TmdbSearchResult[]> {
  const trimmed = query.trim().slice(0, 200);
  if (!trimmed) return [];
  const safePage = Number.isInteger(page) && page >= 1 ? Math.min(page, 500) : 1;

  const [esOutcome, enOutcome] = await Promise.allSettled([
    fetchSearchPage(trimmed, safePage, "es-ES"),
    fetchSearchPage(trimmed, safePage, "en-US"),
  ]);

  if (esOutcome.status === "rejected" && enOutcome.status === "rejected") {
    throw esOutcome.reason;
  }

  const esResults = esOutcome.status === "fulfilled" ? esOutcome.value : [];
  const enResults = enOutcome.status === "fulfilled" ? enOutcome.value : [];

  const seen = new Set<string>();
  const merged: TmdbSearchResult[] = [];
  for (const item of [...esResults, ...enResults]) {
    const key = `${item.media_type}-${item.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

async function fetchSearchPage(
  query: string,
  page: number,
  language: string,
): Promise<TmdbSearchResult[]> {
  const raw = await tmdbFetch<unknown>("/search/multi", {
    query: { query, page, include_adult: "false", language },
    // Search results aren't worth caching; user-typed queries are unique.
    revalidate: 0,
  });

  const parsed = tmdbMultiResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`TMDB returned an unexpected payload: ${parsed.error.message}`);
  }

  return parsed.data.results.filter(
    (item): item is TmdbSearchResult => item.media_type === "movie" || item.media_type === "tv",
  );
}

/** Helper: pick the year from a release_date or first_air_date string. */
export function tmdbYear(item: TmdbSearchResult): number | null {
  const date = item.media_type === "movie" ? item.release_date : item.first_air_date;
  if (!date) return null;
  const year = Number.parseInt(date.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

/** Helper: title varies by media kind. */
export function tmdbTitle(item: TmdbSearchResult): string {
  return item.media_type === "movie" ? item.title : item.name;
}

/** Helper: original title varies by media kind. */
export function tmdbOriginalTitle(item: TmdbSearchResult): string | undefined {
  return item.media_type === "movie" ? item.original_title : item.original_name;
}
