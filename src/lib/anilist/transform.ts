import { z } from "zod";
import type { JikanAnime } from "@/lib/jikan/schemas";

export const anilistMediaSchema = z.object({
  id: z.number(),
  idMal: z.number().nullable().optional(),
  isAdult: z.boolean().nullable().optional(),
  title: z
    .object({
      romaji: z.string().nullable().optional(),
      english: z.string().nullable().optional(),
      native: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  format: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  episodes: z.number().nullable().optional(),
  duration: z.number().nullable().optional(),
  season: z.string().nullable().optional(),
  seasonYear: z.number().nullable().optional(),
  startDate: z
    .object({
      year: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
  averageScore: z.number().nullable().optional(),
  popularity: z.number().nullable().optional(),
  description: z.string().nullable().optional(),
  genres: z.array(z.string()).nullable().optional(),
  studios: z
    .object({
      nodes: z
        .array(z.object({ id: z.number(), name: z.string() }))
        .nullable()
        .optional(),
    })
    .nullable()
    .optional(),
  coverImage: z
    .object({
      extraLarge: z.string().nullable().optional(),
      large: z.string().nullable().optional(),
      medium: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  bannerImage: z.string().nullable().optional(),
  trailer: z
    .object({
      id: z.string().nullable().optional(),
      site: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  nextAiringEpisode: z
    .object({
      episode: z.number(),
      airingAt: z.number(),
    })
    .nullable()
    .optional(),
});

export type AnilistMedia = z.infer<typeof anilistMediaSchema>;

/**
 * Canonical genre name -> numeric ID mapping matching MyAnimeList's historical IDs
 * so URL `?genre=` params and `anime:<id>` chips remain stable.
 */
export const CANONICAL_ANIME_GENRES: Record<string, number> = {
  Action: 1,
  Adventure: 2,
  Comedy: 4,
  Mystery: 7,
  Drama: 8,
  Ecchi: 9,
  Fantasy: 10,
  Horror: 14,
  Mecha: 18,
  Music: 19,
  Romance: 22,
  "Sci-Fi": 24,
  Sports: 30,
  "Slice of Life": 36,
  Supernatural: 37,
  Psychological: 40,
  Thriller: 41,
  "Mahou Shoujo": 66,
};

const LOWERCASE_GENRE_TO_ID = new Map<string, number>(
  Object.entries(CANONICAL_ANIME_GENRES).map(([name, id]) => [name.toLowerCase(), id]),
);

const ID_TO_CANONICAL_GENRE = new Map<number, string>(
  Object.entries(CANONICAL_ANIME_GENRES).map(([name, id]) => [id, name]),
);

function hashGenreName(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return 1000 + (hash % 9000);
}

/** Resolves an AniList genre name into a stable positive integer ID. */
export function genreNameToId(name: string): number {
  const known = LOWERCASE_GENRE_TO_ID.get(name.trim().toLowerCase());
  if (known !== undefined) return known;
  return hashGenreName(name.trim().toLowerCase());
}

/** Resolves a numeric genre ID back to an AniList genre name. */
export function genreIdToName(
  id: number,
  catalog?: ReadonlyArray<{ mal_id: number; name: string }>,
): string | undefined {
  const canonical = ID_TO_CANONICAL_GENRE.get(id);
  if (canonical) return canonical;
  return catalog?.find((g) => g.mal_id === id)?.name;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  rsquo: "\u2019",
  lsquo: "\u2018",
  ldquo: "\u201C",
  rdquo: "\u201D",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  nbsp: " ",
};

/**
 * Strips HTML tags and decodes HTML entities from AniList descriptions into clean plain text.
 */
export function cleanAnilistDescription(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let text = raw
    .replace(/\r\n/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");

  text = text.replace(/&([a-zA-Z]+);/g, (full, name: string) => {
    const replacement = NAMED_ENTITIES[name.toLowerCase()];
    return replacement ?? full;
  });

  text = text.replace(/&#(\d+);/g, (full, digits: string) => {
    const code = Number.parseInt(digits, 10);
    if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return full;
    try {
      return String.fromCodePoint(code);
    } catch {
      return full;
    }
  });

  text = text.replace(/&#x([0-9a-fA-F]+);/g, (full, hex: string) => {
    const code = Number.parseInt(hex, 16);
    if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return full;
    try {
      return String.fromCodePoint(code);
    } catch {
      return full;
    }
  });

  const normalized = text
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return normalized.length > 0 ? normalized : null;
}

/** Maps AniList format enum values into the display labels used across the app. */
export function mapAnilistFormat(format: string | null | undefined): string | null {
  switch (format) {
    case "TV":
      return "TV";
    case "TV_SHORT":
      return "TV Short";
    case "MOVIE":
      return "Movie";
    case "SPECIAL":
      return "Special";
    case "OVA":
      return "OVA";
    case "ONA":
      return "ONA";
    case "MUSIC":
      return "Music";
    default:
      return null;
  }
}

/** Maps AniList status enum values into the display status strings expected by JikanAnime. */
export function mapAnilistStatus(status: string | null | undefined): string | null {
  switch (status) {
    case "RELEASING":
      return "Currently Airing";
    case "FINISHED":
      return "Finished Airing";
    case "NOT_YET_RELEASED":
      return "Not yet aired";
    case "CANCELLED":
      return "Cancelled";
    case "HIATUS":
      return "Hiatus";
    default:
      return null;
  }
}

/**
 * Normalizes an AniList Media record into the canonical `JikanAnime` domain shape
 * so cards, library items, discover grids, and preview pages stay 100% compatible.
 */
export function mapAnilistToJikanAnime(media: AnilistMedia): JikanAnime {
  const sourceId = media.idMal ?? media.id;
  const title =
    media.title?.romaji?.trim() ||
    media.title?.english?.trim() ||
    media.title?.native?.trim() ||
    `Anime #${sourceId}`;

  return {
    mal_id: sourceId,
    images: {
      jpg: {
        large_image_url: media.coverImage?.extraLarge ?? media.coverImage?.large ?? null,
        image_url: media.coverImage?.large ?? media.coverImage?.extraLarge ?? null,
        small_image_url: media.coverImage?.medium ?? null,
      },
    },
    title,
    title_english: media.title?.english?.trim() || null,
    title_japanese: media.title?.native?.trim() || null,
    type: mapAnilistFormat(media.format),
    episodes: media.episodes ?? null,
    status: mapAnilistStatus(media.status),
    duration:
      typeof media.duration === "number" && media.duration > 0
        ? `${media.duration} min per ep`
        : null,
    year: media.seasonYear ?? media.startDate?.year ?? null,
    season: media.season ? media.season.toLowerCase() : null,
    score:
      typeof media.averageScore === "number" && media.averageScore > 0
        ? Number((media.averageScore / 10).toFixed(2))
        : null,
    members: media.popularity ?? null,
    synopsis: cleanAnilistDescription(media.description),
    genres: (media.genres ?? [])
      .map((name) => name.trim())
      .filter((name) => name.length > 0 && name.toLowerCase() !== "hentai")
      .map((name) => ({
        mal_id: genreNameToId(name),
        type: "anime",
        name,
      })),
    studios: (media.studios?.nodes ?? []).map((s) => ({
      mal_id: s.id,
      name: s.name,
    })),
  };
}

/** Removes duplicate items sharing the same `mal_id` while preserving order. */
export function dedupeByMalId(items: JikanAnime[]): JikanAnime[] {
  const seen = new Set<number>();
  const out: JikanAnime[] = [];
  for (const item of items) {
    if (seen.has(item.mal_id)) continue;
    seen.add(item.mal_id);
    out.push(item);
  }
  return out;
}
