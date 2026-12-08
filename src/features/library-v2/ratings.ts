import "server-only";

import { serverEnv } from "@/lib/env/server";
import { getOmdbRatings } from "@/lib/omdb/client";
import type { OmdbRatings } from "@/lib/omdb/schemas";
import { getAggregatedRatings } from "@/lib/ratings/aggregator";
import { getImdbId } from "@/lib/tmdb/discover";

/**
 * Aggregates IMDb, Rotten Tomatoes (critics + audience), and Metacritic
 * ratings for a single movie, series, or anime title. Returns null when no
 * external score is available — callers then fall back to the source star.
 */
export async function fetchTitleRatings(
  source: string,
  kind: string,
  sourceId: string,
): Promise<OmdbRatings | null> {
  return getAggregatedRatings(source, kind, sourceId).catch(() => null);
}

/**
 * Batch OMDb ratings for a bounded set of TMDB titles (the recommendations
 * carousel). Keyed by `${kind}-${id}` so it lines up with the poster cards'
 * `key`. Runs all lookups in parallel and tolerates per-title failures.
 */
export async function fetchPosterRatings(
  items: ReadonlyArray<{ id: number; kind: "movie" | "tv" }>,
): Promise<Map<string, OmdbRatings>> {
  const out = new Map<string, OmdbRatings>();
  if (!serverEnv.OMDB_API_KEY || items.length === 0) return out;

  const settled = await Promise.allSettled(
    items.map(async (item) => {
      const imdbId = await getImdbId(item.id, item.kind).catch(() => null);
      const ratings = imdbId ? await getOmdbRatings(imdbId).catch(() => null) : null;
      return ratings ? ([`${item.kind}-${item.id}`, ratings] as const) : null;
    }),
  );
  for (const outcome of settled) {
    if (outcome.status === "fulfilled" && outcome.value) {
      out.set(outcome.value[0], outcome.value[1]);
    }
  }
  return out;
}
