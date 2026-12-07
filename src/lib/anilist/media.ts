import "server-only";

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

/**
 * Fetches one anime by either its MyAnimeList ID (`idMal`) or AniList ID (`id`)
 * using `Page` lookups so missing records return `null` instead of HTTP 404.
 */
export async function fetchAnilistMediaBySourceId(
  sourceId: string | number,
  revalidate: number | false = 86400,
): Promise<AnilistMedia | null> {
  const id = typeof sourceId === "number" ? sourceId : Number.parseInt(sourceId, 10);
  if (!Number.isFinite(id) || id <= 0) return null;

  const raw = await anilistQuery<unknown>(LOOKUP_BY_SOURCE_ID_QUERY, { id }, { revalidate });
  const parsed = dualLookupSchema.parse(raw);
  return parsed.byMal?.media[0] ?? parsed.byAl?.media[0] ?? null;
}

/**
 * Searches AniList for anime matching a free-text query, sorted by popularity
 * so flagship series surface first. Cached 5 minutes to deduplicate typeahead
 * and full search queries.
 */
export async function searchAnilistAnime(query: string): Promise<JikanAnime[]> {
  const trimmed = query.trim();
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
