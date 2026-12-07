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
  /** FilmAffinity rating, e.g. "8.8" (out of 10). */
  filmaffinity?: string | null;
  /** Canonical FilmAffinity Spanish URL when known. */
  filmaffinityUrl?: string | null;
  /** Metacritic Metascore, e.g. "87" (out of 100). */
  metacritic: string | null;
  /** Canonical Metacritic URL when known. */
  metacriticUrl?: string | null;
};

export type ExternalRatings = OmdbRatings;
