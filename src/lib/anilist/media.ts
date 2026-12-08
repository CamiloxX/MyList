import "server-only";

import { cache } from "react";
import { z } from "zod";
import type { JikanAnime } from "@/lib/jikan/schemas";
import { anilistQuery } from "./client";
import {
  type AnilistMedia,
  anilistMediaSchema,
  dedupeByMalId,
  mapAnilistToJikanAnime,
} from "./transform";

export const ANILIST_MEDIA_FIELDS = `
  id
  idMal
  isAdult
  title {
    romaji
    english
    native
  }
  format
  status
  episodes
  duration
  season
  seasonYear
  startDate {
    year
  }
  averageScore
  popularity
  description(asHtml: false)
  genres
  studios(isMain: true) {
    nodes {
      id
      name
    }
  }
  coverImage {
    extraLarge
    large
    medium
  }
  bannerImage
  trailer {
    id
    site
  }
  nextAiringEpisode {
    episode
    airingAt
  }
`;

const NUMERIC_ID_RE = /^\d+$/;

function parsePositiveIntId(sourceId: string | number): number | null {
  if (typeof sourceId === "number") {
    return Number.isSafeInteger(sourceId) && sourceId > 0 ? sourceId : null;
  }
  const trimmed = sourceId.trim();
  if (!NUMERIC_ID_RE.test(trimmed)) return null;
  const id = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

const dualLookupSchema = z.object({
  byMal: z
    .object({
      media: z.array(anilistMediaSchema).default([]),
    })
    .nullable()
    .optional(),
  byAl: z
    .object({
      media: z.array(anilistMediaSchema).default([]),
    })
    .nullable()
    .optional(),
});

const searchPageSchema = z.object({
  Page: z
    .object({
      media: z.array(anilistMediaSchema).default([]),
    })
    .nullable()
    .optional(),
});

const LOOKUP_BY_SOURCE_ID_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) {
        ${ANILIST_MEDIA_FIELDS}
      }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) {
        ${ANILIST_MEDIA_FIELDS}
      }
    }
  }
`;

const SEARCH_ANIME_QUERY = `
  query ($search: String) {
    Page(page: 1, perPage: 15) {
      media(search: $search, type: ANIME, isAdult: false, sort: [POPULARITY_DESC]) {
        ${ANILIST_MEDIA_FIELDS}
      }
    }
  }
`;

const loadAnilistMediaById = cache(
  async (id: number, revalidate: number | false): Promise<AnilistMedia | null> => {
    const raw = await anilistQuery<unknown>(LOOKUP_BY_SOURCE_ID_QUERY, { id }, { revalidate });
    const parsed = dualLookupSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`AniList lookup unexpected payload: ${parsed.error.message}`);
    }
    return parsed.data.byMal?.media[0] ?? parsed.data.byAl?.media[0] ?? null;
  },
);

/**
 * Fetches one anime by either its MyAnimeList ID (`idMal`) or AniList ID (`id`)
 * using `Page` lookups so missing records return `null` instead of HTTP 404.
 * Deduplicated per render via React.cache.
 */
export async function fetchAnilistMediaBySourceId(
  sourceId: string | number,
  revalidate: number | false = 86400,
): Promise<AnilistMedia | null> {
  const id = parsePositiveIntId(sourceId);
  if (!id) return null;
  return loadAnilistMediaById(id, revalidate);
}

/**
 * Searches AniList for anime matching a free-text query, sorted by popularity
 * so flagship series surface first. Cached 5 minutes to deduplicate typeahead
 * and full search queries.
 */
export async function searchAnilistAnime(query: string): Promise<JikanAnime[]> {
  const trimmed = query.trim().slice(0, 200);
  if (!trimmed) return [];

  const raw = await anilistQuery<unknown>(
    SEARCH_ANIME_QUERY,
    { search: trimmed },
    { revalidate: 300 },
  );
  const parsed = searchPageSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`AniList returned an unexpected search payload: ${parsed.error.message}`);
  }

  const list = parsed.data.Page?.media ?? [];
  return dedupeByMalId(list.map(mapAnilistToJikanAnime));
}
