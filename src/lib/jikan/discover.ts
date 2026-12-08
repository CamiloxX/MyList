import "server-only";

import { cache } from "react";
import { z } from "zod";
import { anilistQuery } from "@/lib/anilist/client";
import { ANILIST_MEDIA_FIELDS } from "@/lib/anilist/media";
import {
  anilistMediaSchema,
  CANONICAL_ANIME_GENRES,
  dedupeByMalId,
  genreIdToName,
  genreNameToId,
  mapAnilistToJikanAnime,
} from "@/lib/anilist/transform";
import type { JikanAnime, JikanGenre } from "./schemas";

const DEFAULT_REVALIDATE = 60 * 60 * 6; // 6h

function normalizePage(page: number | undefined): number {
  if (typeof page !== "number" || !Number.isFinite(page) || page < 1) return 1;
  return Math.min(500, Math.floor(page));
}

export type JikanAnimeType = "tv" | "movie" | "ova" | "ona" | "special" | "music";
export type JikanTopFilter = "airing" | "upcoming" | "bypopularity" | "favorite";

export type DiscoverAnimeFilters = {
  genres?: number[];
  type?: JikanAnimeType;
  year?: number;
  minScore?: number;
  page?: number;
};

const pageResponseSchema = z.object({
  Page: z
    .object({
      media: z.array(anilistMediaSchema).default([]),
    })
    .nullable()
    .optional(),
});

const genresResponseSchema = z.object({
  GenreCollection: z.array(z.string()).default([]),
});

const recommendationMediaSchema = anilistMediaSchema.extend({
  type: z.string().nullable().optional(),
});

const recommendationsBlockSchema = z.object({
  recommendations: z
    .object({
      nodes: z
        .array(
          z.object({
            mediaRecommendation: recommendationMediaSchema.nullable().optional(),
          }),
        )
        .default([]),
    })
    .nullable()
    .optional(),
});

const recommendationsQuerySchema = z.object({
  byMal: z
    .object({ media: z.array(recommendationsBlockSchema).default([]) })
    .nullable()
    .optional(),
  byAl: z
    .object({ media: z.array(recommendationsBlockSchema).default([]) })
    .nullable()
    .optional(),
});

const TOP_ANIME_QUERY = `
  query ($page: Int, $format: MediaFormat, $status: MediaStatus, $sort: [MediaSort]) {
    Page(page: $page, perPage: 24) {
      media(type: ANIME, isAdult: false, format: $format, status: $status, sort: $sort) {
        ${ANILIST_MEDIA_FIELDS}
      }
    }
  }
`;

const DISCOVER_ANIME_QUERY = `
  query ($page: Int, $genres: [String], $format: MediaFormat, $seasonYear: Int, $minScore: Int) {
    Page(page: $page, perPage: 24) {
      media(
        type: ANIME
        isAdult: false
        genre_in: $genres
        format: $format
        seasonYear: $seasonYear
        averageScore_greater: $minScore
        sort: [SCORE_DESC, POPULARITY_DESC]
      ) {
        ${ANILIST_MEDIA_FIELDS}
      }
    }
  }
`;

const GENRES_QUERY = `
  query {
    GenreCollection
  }
`;

const RECOMMENDATIONS_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) {
        recommendations(perPage: 15, sort: [RATING_DESC]) {
          nodes {
            mediaRecommendation {
              type
              ${ANILIST_MEDIA_FIELDS}
            }
          }
        }
      }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) {
        recommendations(perPage: 15, sort: [RATING_DESC]) {
          nodes {
            mediaRecommendation {
              type
              ${ANILIST_MEDIA_FIELDS}
            }
          }
        }
      }
    }
  }
`;

function toAnilistFormat(type: JikanAnimeType | undefined): string | undefined {
  switch (type) {
    case "tv":
      return "TV";
    case "movie":
      return "MOVIE";
    case "ova":
      return "OVA";
    case "ona":
      return "ONA";
    case "special":
      return "SPECIAL";
    case "music":
      return "MUSIC";
    default:
      return undefined;
  }
}

/**
 * Top anime list via AniList. Defaults to "by popularity" which is the closest
 * analogue to TMDB's trending endpoint.
 */
export async function getTopAnime(
  options: { filter?: JikanTopFilter; type?: JikanAnimeType; page?: number } = {},
): Promise<JikanAnime[]> {
  let status: string | undefined;
  let sort: string[] = ["POPULARITY_DESC"];

  switch (options.filter) {
    case "airing":
      status = "RELEASING";
      sort = ["POPULARITY_DESC"];
      break;
    case "upcoming":
      status = "NOT_YET_RELEASED";
      sort = ["POPULARITY_DESC"];
      break;
    case "favorite":
      sort = ["FAVOURITES_DESC"];
      break;
    default:
      sort = ["POPULARITY_DESC"];
      break;
  }

  const raw = await anilistQuery<unknown>(
    TOP_ANIME_QUERY,
    {
      page: normalizePage(options.page),
      format: toAnilistFormat(options.type),
      status,
      sort,
    },
    { revalidate: DEFAULT_REVALIDATE },
  );

  const parsed = pageResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`AniList top anime unexpected payload: ${parsed.error.message}`);
  }
  return dedupeByMalId((parsed.data.Page?.media ?? []).map(mapAnilistToJikanAnime));
}

async function resolveGenreNames(ids: number[] | undefined): Promise<string[]> {
  if (!ids || ids.length === 0) return [];
  const hasUnknownId = ids.some((id) => genreIdToName(id) === undefined);
  const catalog = hasUnknownId ? await getAnimeGenres().catch(() => []) : undefined;

  const out: string[] = [];
  for (const id of ids) {
    const name = genreIdToName(id, catalog);
    if (name) out.push(name);
  }
  return out;
}

/**
 * Discover anime by genre / type / year / score via AniList GraphQL.
 * If multi-genre filtering yields fewer than 4 items on page 1, supplements
 * with the top genre so personalized recommendations are never sparse.
 */
export async function discoverAnime(filters: DiscoverAnimeFilters = {}): Promise<JikanAnime[]> {
  const genreNames = await resolveGenreNames(filters.genres);
  const page = normalizePage(filters.page);
  const format = toAnilistFormat(filters.type);
  const minScore =
    typeof filters.minScore === "number" &&
    Number.isFinite(filters.minScore) &&
    filters.minScore > 0
      ? Math.max(0, Math.round(filters.minScore * 10) - 1)
      : undefined;

  const runDiscover = async (genresArg: string[] | undefined): Promise<JikanAnime[]> => {
    const raw = await anilistQuery<unknown>(
      DISCOVER_ANIME_QUERY,
      {
        page,
        genres: genresArg && genresArg.length > 0 ? genresArg : undefined,
        format,
        seasonYear: filters.year,
        minScore,
      },
      { revalidate: DEFAULT_REVALIDATE },
    );

    const parsed = pageResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`AniList discover unexpected payload: ${parsed.error.message}`);
    }
    return dedupeByMalId((parsed.data.Page?.media ?? []).map(mapAnilistToJikanAnime));
  };

  const results = await runDiscover(genreNames);
  const primaryGenre = genreNames[0];
  if (page === 1 && genreNames.length > 1 && results.length < 4 && primaryGenre) {
    const fallback = await runDiscover([primaryGenre]).catch(() => []);
    return dedupeByMalId([...results, ...fallback]);
  }
  return results;
}

const loadAnimeRecommendations = cache(async (malId: number): Promise<JikanAnime[]> => {
  const raw = await anilistQuery<unknown>(
    RECOMMENDATIONS_QUERY,
    { id: malId },
    { revalidate: DEFAULT_REVALIDATE },
  );
  const parsed = recommendationsQuerySchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`AniList recommendations unexpected payload: ${parsed.error.message}`);
  }

  const nodes =
    parsed.data.byMal?.media[0]?.recommendations?.nodes ??
    parsed.data.byAl?.media[0]?.recommendations?.nodes ??
    [];

  const mediaList = nodes
    .map((n) => n.mediaRecommendation)
    .filter(
      (m): m is NonNullable<typeof m> =>
        m != null && m.isAdult !== true && (m.type == null || m.type === "ANIME"),
    );

  return dedupeByMalId(mediaList.map(mapAnilistToJikanAnime));
});

/** Anime recommendations from AniList for a MAL or AniList id. */
export async function getAnimeRecommendations(malId: number): Promise<JikanAnime[]> {
  if (!Number.isSafeInteger(malId) || malId <= 0) return [];
  return loadAnimeRecommendations(malId);
}

const loadAnimeGenres = cache(async (): Promise<JikanGenre[]> => {
  try {
    const raw = await anilistQuery<unknown>(GENRES_QUERY, {}, { revalidate: 60 * 60 * 24 });
    const parsed = genresResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`AniList GenreCollection unexpected payload: ${parsed.error.message}`);
    }
    return parsed.data.GenreCollection.map((name) => name.trim())
      .filter((name) => name.length > 0 && name.toLowerCase() !== "hentai")
      .map((name) => ({
        mal_id: genreNameToId(name),
        name,
      }));
  } catch (error) {
    console.warn("[anilist-genres] falling back to canonical genres:", error);
    return Object.entries(CANONICAL_ANIME_GENRES).map(([name, mal_id]) => ({ mal_id, name }));
  }
});

/** Catalog of anime genres from AniList, cached for a day and deduplicated per render. */
export async function getAnimeGenres(): Promise<JikanGenre[]> {
  return loadAnimeGenres();
}
