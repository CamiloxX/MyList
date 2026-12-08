import "server-only";

import { cache } from "react";
import { anilistQuery } from "./client";
import {
  type AnimeStreamingProvider,
  parseAnilistStreamingLinks,
  type StreamingLink,
} from "./streaming-utils";

export type { AnimeStreamingProvider } from "./streaming-utils";

// Anime rows store the MAL id (or AniList id when idMal is absent); query both
// `idMal` and `id` via Page. `externalLinks` carries streaming sites with a
// white silhouette `icon`, its intended background `color`, and a deep link.
const STREAMING_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) {
        externalLinks { site url type icon color }
      }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) {
        externalLinks { site url type icon color }
      }
    }
  }
`;

type StreamingQueryResult = {
  byMal?: { media?: Array<{ externalLinks?: StreamingLink[] | null }> | null } | null;
  byAl?: { media?: Array<{ externalLinks?: StreamingLink[] | null }> | null } | null;
};

const NUMERIC_ID_RE = /^\d+$/;

const loadAnilistStreamingProviders = cache(
  async (id: number): Promise<AnimeStreamingProvider[]> => {
    try {
      const data = await anilistQuery<StreamingQueryResult>(
        STREAMING_QUERY,
        { id },
        { revalidate: 86400 },
      );
      const malNode = Array.isArray(data.byMal?.media) ? data.byMal.media[0] : null;
      const alNode = Array.isArray(data.byAl?.media) ? data.byAl.media[0] : null;
      const links = malNode?.externalLinks ?? alNode?.externalLinks ?? [];
      return parseAnilistStreamingLinks(links);
    } catch (error) {
      console.warn("[anilist-streaming] failed:", error);
      return [];
    }
  },
);

/**
 * Streaming providers for an anime from AniList's `externalLinks` (filtered to
 * STREAMING), keyed by MAL or AniList id. Each carries the site name, a deep
 * link, an optional brand icon URL, and a validated hex color. Returns an empty
 * array on any failure or when there are no streaming links. Cached 24h +
 * deduplicated per render via React.cache.
 */
export async function getAnilistStreamingProviders(
  malId: string,
): Promise<AnimeStreamingProvider[]> {
  const trimmed = malId.trim();
  if (!NUMERIC_ID_RE.test(trimmed)) return [];
  const id = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(id) || id <= 0) return [];
  return loadAnilistStreamingProviders(id);
}
