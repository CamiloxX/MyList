import "server-only";

import { cache } from "react";
import { anilistQuery } from "./client";

// Our anime rows store the MyAnimeList id (or AniList id when idMal is absent)
// as source_id. Looking up both `idMal` and `id` via Page ensures either works
// without HTTP 404. `nextAiringEpisode` is null when the show isn't airing.
const NEXT_EPISODE_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) {
        nextAiringEpisode { episode airingAt }
      }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) {
        nextAiringEpisode { episode airingAt }
      }
    }
  }
`;

type NextEpisodeQueryResult = {
  byMal?: {
    media?: Array<{ nextAiringEpisode?: { episode?: number; airingAt?: number } | null }> | null;
  } | null;
  byAl?: {
    media?: Array<{ nextAiringEpisode?: { episode?: number; airingAt?: number } | null }> | null;
  } | null;
};

export type AnilistNextEpisode = {
  episode: number;
  /** Unix seconds (UTC) when the episode airs. */
  airingAt: number;
};

const NUMERIC_ID_RE = /^\d+$/;

const loadAnilistNextEpisode = cache(async (id: number): Promise<AnilistNextEpisode | null> => {
  try {
    const data = await anilistQuery<NextEpisodeQueryResult>(
      NEXT_EPISODE_QUERY,
      { id },
      { revalidate: 3600 },
    );
    const malNode = Array.isArray(data.byMal?.media) ? data.byMal.media[0] : null;
    const alNode = Array.isArray(data.byAl?.media) ? data.byAl.media[0] : null;
    const nae = malNode?.nextAiringEpisode ?? alNode?.nextAiringEpisode;
    if (
      !nae ||
      typeof nae.episode !== "number" ||
      !Number.isInteger(nae.episode) ||
      nae.episode <= 0 ||
      typeof nae.airingAt !== "number" ||
      !Number.isFinite(nae.airingAt) ||
      nae.airingAt <= 0
    ) {
      return null;
    }
    return { episode: nae.episode, airingAt: nae.airingAt };
  } catch (error) {
    console.warn("[anilist-next-episode] failed:", error);
    return null;
  }
});

/**
 * Fetches the next airing episode (number + exact timestamp) for an anime from
 * AniList, keyed by its MAL or AniList id. Returns null when the show isn't
 * currently airing, has no AniList entry, or on any failure. Deduplicated per render.
 */
export async function getAnilistNextEpisode(malId: string): Promise<AnilistNextEpisode | null> {
  const trimmed = malId.trim();
  if (!NUMERIC_ID_RE.test(trimmed)) return null;
  const id = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return loadAnilistNextEpisode(id);
}
