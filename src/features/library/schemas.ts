import { z } from "zod";
import { isValidIsoCalendarDate } from "@/lib/dates";

export const PLATFORMS = [
  "Netflix",
  "Prime Video",
  "Disney+",
  "HBO Max",
  "Apple TV+",
  "Crunchyroll",
  "YouTube",
  "Cine",
  "Otra",
] as const;
export type Platform = (typeof PLATFORMS)[number];

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida (YYYY-MM-DD)")
  .refine((value) => isValidIsoCalendarDate(value), { message: "Fecha inválida" });

export const watchEntrySchema = z.object({
  mediaItemId: z.string().uuid(),
  watchedOn: isoDateSchema,
  rating: z
    .number()
    .int("Calificación entera")
    .min(1, "Mínimo 1")
    .max(10, "Máximo 10")
    .nullable()
    .optional(),
  platform: z.string().max(60).nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export type WatchEntryInput = z.infer<typeof watchEntrySchema>;

export const addToLibrarySchema = z.object({
  source: z.enum(["tmdb", "anilist"]),
  // Provider ids are positive integers (TMDB id / MAL id). Constrain the shape
  // so a crafted source_id can't be interpolated into the TMDB/Jikan request
  // path (path traversal / query injection on calls carrying TMDB_API_KEY).
  sourceId: z.string().regex(/^[0-9]+$/, "sourceId inválido"),
  kind: z.enum(["movie", "tv", "anime"]),
  title: z.string().min(1),
  originalTitle: z.string().optional(),
  posterUrl: z.string().nullable().optional(),
  year: z.number().nullable().optional(),
  runtimeMinutes: z.number().nullable().optional(),
  episodeCount: z.number().nullable().optional(),
  genres: z.array(z.union([z.string(), z.number()])).default([]),
  rawMetadata: z.unknown().optional(),
});
export type AddToLibraryInput = z.infer<typeof addToLibrarySchema>;

export const setEpisodesWatchedSchema = z.object({
  mediaItemId: z.string().uuid(),
  count: z.number().int().min(0).max(100_000),
});
export type SetEpisodesWatchedInput = z.infer<typeof setEpisodesWatchedSchema>;
