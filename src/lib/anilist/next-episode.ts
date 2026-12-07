import "server-only";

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

/**
 * Fetches the next airing episode (number + exact timestamp) for an anime from
 * AniList, keyed by its MAL or AniList id. Returns null when the show isn't
 * currently airing, has no AniList entry, or on any failure.
 */
export async function getAnilistNextEpisode(malId: string): Promise<AnilistNextEpisode | null> {
  const id = Number.parseInt(malId, 10);
  if (!Number.isFinite(id) || id <= 0) return null;

  try {
    const data = await anilistQuery<NextEpisodeQueryResult>(
      NEXT_EPISODE_QUERY,
      { id },
      { revalidate: 3600 },
    );
    const nae =
      data.byMal?.media?.[0]?.nextAiringEpisode ?? data.byAl?.media?.[0]?.nextAiringEpisode;
    if (!nae || typeof nae.episode !== "number" || typeof nae.airingAt !== "number") {
      return null;
    }
    return { episode: nae.episode, airingAt: nae.airingAt };
  } catch (error) {
    console.warn("[anilist-next-episode] failed:", error);
    return null;
  }
}
