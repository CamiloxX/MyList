import "server-only";

import { cache } from "react";
import { z } from "zod";
import { tmdbFetch } from "./client";

const tmdbVideoSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  site: z.string(),
  type: z.string(),
  official: z.boolean().optional().default(false),
  iso_639_1: z.string().nullable().optional(),
});

const tmdbVideosResponseSchema = z.object({
  results: z.array(tmdbVideoSchema),
});

type TmdbVideo = z.infer<typeof tmdbVideoSchema>;

const YOUTUBE_KEY_RE = /^[A-Za-z0-9_-]{4,64}$/;
const NUMERIC_ID_RE = /^\d+$/;

export type TmdbTrailer = {
  /** YouTube video id, ready to embed at /embed/{key}. */
  youtubeKey: string;
  /** TMDB-provided trailer name; useful as the dialog accessible name. */
  name: string;
};

async function fetchVideosForLanguage(
  kind: "movie" | "tv",
  id: string,
  language: string,
): Promise<TmdbVideo[]> {
  const raw = await tmdbFetch<unknown>(`/${kind}/${id}/videos`, {
    query: { language },
    revalidate: 86400,
  });
  return tmdbVideosResponseSchema.parse(raw).results;
}

function pickBestTrailer(videos: TmdbVideo[]): TmdbTrailer | null {
  const youtubeTrailers = videos.filter((v) => {
    if (v.site !== "YouTube" || v.type !== "Trailer") return false;
    return YOUTUBE_KEY_RE.test(v.key.trim());
  });
  if (youtubeTrailers.length === 0) return null;
  // Prefer official trailers over fan-made / unofficial uploads. TMDB returns
  // them in publish order, so within the same officiality bucket the first
  // result is the most recent — usually what users expect for "the" trailer.
  const sorted = [...youtubeTrailers].sort((a, b) => {
    if (a.official === b.official) return 0;
    return a.official ? -1 : 1;
  });
  const pick = sorted[0];
  return pick ? { youtubeKey: pick.key.trim(), name: pick.name } : null;
}

const loadTmdbTrailer = cache(
  async (kind: "movie" | "tv", cleanId: string): Promise<TmdbTrailer | null> => {
    try {
      const [esRes, enRes] = await Promise.allSettled([
        fetchVideosForLanguage(kind, cleanId, "es-ES"),
        fetchVideosForLanguage(kind, cleanId, "en-US"),
      ]);

      if (esRes.status === "fulfilled") {
        const trailer = pickBestTrailer(esRes.value);
        if (trailer) return trailer;
      }
      if (enRes.status === "fulfilled") {
        return pickBestTrailer(enRes.value);
      }

      if (esRes.status === "rejected") {
        console.warn("[tmdb-trailer] es-ES failed:", esRes.reason);
      }
      if (enRes.status === "rejected") {
        console.warn("[tmdb-trailer] en-US failed:", enRes.reason);
      }
      return null;
    } catch (error) {
      console.warn("[tmdb-trailer] failed:", error);
      return null;
    }
  },
);

/**
 * Returns the best YouTube trailer for a TMDB movie or TV show. Fetches the
 * Spanish and English video lists in parallel, preferring Spanish (matching
 * the rest of the catalog data) and falling back to English when absent.
 * Returns null on any failure or when the title simply has no usable trailer —
 * callers should treat null as "hide the watch-trailer button" rather than as an error.
 *
 * Cached for 24h and deduplicated per render via React.cache.
 */
export async function getTmdbTrailer(
  kind: "movie" | "tv",
  id: string,
): Promise<TmdbTrailer | null> {
  const cleanId = id.trim();
  if (!NUMERIC_ID_RE.test(cleanId)) return null;
  return loadTmdbTrailer(kind, cleanId);
}
