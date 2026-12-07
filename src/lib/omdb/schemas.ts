import { z } from "zod";

/**
 * OMDb returns Ratings as an array of source/value pairs. We normalize this
 * downstream into a flat object keyed by source.
 */
const ratingEntrySchema = z.object({
  Source: z.string(),
  Value: z.string(),
});

/**
 * Successful response shape. Many fields are returned as the literal string
 * "N/A" instead of being absent, so callers must filter those out.
 */
const omdbHitSchema = z.object({
  Response: z.literal("True"),
  Title: z.string().optional(),
  Year: z.string().optional(),
  imdbID: z.string().optional(),
  imdbRating: z.string().optional(),
  imdbVotes: z.string().optional(),
  Metascore: z.string().optional(),
  Ratings: z.array(ratingEntrySchema).default([]),
});

const omdbMissSchema = z.object({
  Response: z.literal("False"),
  Error: z.string().optional(),
});

export const omdbResponseSchema = z.discriminatedUnion("Response", [omdbHitSchema, omdbMissSchema]);
export type OmdbResponse = z.infer<typeof omdbResponseSchema>;

/** Normalized multi-source external rating set exposed to UI components. */
export type OmdbRatings = {
  /** IMDb rating, e.g. "9.5" (out of 10). */
  imdb: string | null;
  /** Canonical IMDb title URL when known. */
  imdbUrl?: string | null;
  /** Rotten Tomatoes Critics ("Tomatometer") percentage, e.g. "96". */
  rottenTomatoes: string | null;
  /** Rotten Tomatoes Audience ("Popcornmeter") percentage, e.g. "97". */
  rottenTomatoesAudience?: string | null;
  /** Canonical Rotten Tomatoes URL when known. */
  rottenTomatoesUrl?: string | null;
  /** Metacritic Metascore, e.g. "87" (out of 100). */
  metacritic: string | null;
  /** Canonical Metacritic URL when known. */
  metacriticUrl?: string | null;
  /** MyAnimeList community score, e.g. "9.24" (out of 10). */
  myAnimeList?: string | null;
  /** Canonical MyAnimeList anime URL when known. */
  myAnimeListUrl?: string | null;
  /** AniList community approval percentage, e.g. "90" (0–100%). */
  anilist?: string | null;
  /** Canonical AniList anime URL when known. */
  anilistUrl?: string | null;
  /** Kitsu community approval percentage, e.g. "89" (0–100%). */
  kitsu?: string | null;
  /** Canonical Kitsu anime URL when known. */
  kitsuUrl?: string | null;
};

export type ExternalRatings = OmdbRatings;
