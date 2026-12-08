import "server-only";

import { cache } from "react";
import { z } from "zod";
import type { AiringStatus } from "@/lib/airing-status";
import { anilistQuery } from "@/lib/anilist/client";

const airingMediaSchema = z.object({
  status: z.string().nullable().optional(),
  nextAiringEpisode: z
    .object({
      episode: z.number(),
      airingAt: z.number(),
    })
    .nullable()
    .optional(),
  airingSchedule: z
    .object({
      nodes: z
        .array(
          z.object({
            episode: z.number(),
            airingAt: z.number(),
          }),
        )
        .default([]),
    })
    .nullable()
    .optional(),
});

const airingQuerySchema = z.object({
  byMal: z
    .object({ media: z.array(airingMediaSchema).default([]) })
    .nullable()
    .optional(),
  byAl: z
    .object({ media: z.array(airingMediaSchema).default([]) })
    .nullable()
    .optional(),
});

const AIRING_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) {
        status
        nextAiringEpisode { episode airingAt }
        airingSchedule(notYetAired: false, perPage: 5) {
          nodes { episode airingAt }
        }
      }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) {
        status
        nextAiringEpisode { episode airingAt }
        airingSchedule(notYetAired: false, perPage: 5) {
          nodes { episode airingAt }
        }
      }
    }
  }
`;

export type JikanAiring = {
  /** Whether the show is currently broadcasting new episodes. */
  airing: boolean;
  /** Broadcast weekday in plural form ("Mondays"), in JST. Null if unknown. */
  broadcastDay: string | null;
};

const NUMERIC_ID_RE = /^\d+$/;

const loadAiringMedia = cache(async (id: number) => {
  const raw = await anilistQuery<unknown>(AIRING_QUERY, { id }, { revalidate: 3600 });
  const parsed = airingQuerySchema.parse(raw);
  return parsed.byMal?.media[0] ?? parsed.byAl?.media[0] ?? null;
});

async function fetchAiringMedia(malId: string) {
  const trimmed = malId.trim();
  if (!NUMERIC_ID_RE.test(trimmed)) return null;
  const id = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return loadAiringMedia(id);
}

function formatJstWeekdayPlural(unixSeconds: number): string | null {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) return null;
  const date = new Date(unixSeconds * 1000);
  if (Number.isNaN(date.getTime())) return null;
  const weekday = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    timeZone: "Asia/Tokyo",
  }).format(date);
  return `${weekday}s`;
}

/**
 * Fetches an anime's airing status + weekly broadcast day from AniList.
 * Returns null on failure so the cron skips this title gracefully.
 *
 * Cached 1h to dedupe many users tracking the same anime within one daily run.
 */
export async function getJikanAiring(malId: string): Promise<JikanAiring | null> {
  try {
    const media = await fetchAiringMedia(malId);
    if (!media) return null;

    const nodes = media.airingSchedule?.nodes ?? [];
    const lastNode = nodes[nodes.length - 1];
    const timestamp = media.nextAiringEpisode?.airingAt ?? lastNode?.airingAt ?? null;

    return {
      airing: media.status === "RELEASING" || media.nextAiringEpisode != null,
      broadcastDay: timestamp != null ? formatJstWeekdayPlural(timestamp) : null,
    };
  } catch (error) {
    console.warn("[anilist-airing] failed:", error);
    return null;
  }
}

/**
 * Classifies an anime's airing state for the detail-page badge and the
 * "notify new episodes" auto-toggle. Returns "unknown" on failure.
 */
export async function getJikanAiringStatus(malId: string): Promise<AiringStatus> {
  try {
    const media = await fetchAiringMedia(malId);
    if (!media) return "unknown";

    if (media.status === "RELEASING" || media.nextAiringEpisode != null) return "airing";
    if (media.status === "NOT_YET_RELEASED") return "upcoming";
    if (media.status === "FINISHED" || media.status === "CANCELLED") return "ended";
    return "unknown";
  } catch (error) {
    console.warn("[anilist-airing-status] failed:", error);
    return "unknown";
  }
}
