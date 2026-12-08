import "server-only";

import { cache } from "react";
import { z } from "zod";
import type { SeasonEpisodeItem } from "@/lib/tmdb/tv";
import { anilistQuery } from "./client";

const streamingEpisodeSchema = z.object({
  title: z.string().nullable().optional(),
  thumbnail: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  site: z.string().nullable().optional(),
});

const anilistEpisodeMediaSchema = z.object({
  id: z.number(),
  episodes: z.number().nullable().optional(),
  nextAiringEpisode: z
    .object({
      episode: z.number(),
    })
    .nullable()
    .optional(),
  streamingEpisodes: z.array(streamingEpisodeSchema).default([]),
});

const anilistEpisodeResponseSchema = z.object({
  byMal: z
    .object({
      media: z.array(anilistEpisodeMediaSchema).default([]),
    })
    .nullable()
    .optional(),
  byAl: z
    .object({
      media: z.array(anilistEpisodeMediaSchema).default([]),
    })
    .nullable()
    .optional(),
});

const ANILIST_EPISODES_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) {
        id
        episodes
        nextAiringEpisode { episode }
        streamingEpisodes { title thumbnail url site }
      }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) {
        id
        episodes
        nextAiringEpisode { episode }
        streamingEpisodes { title thumbnail url site }
      }
    }
  }
`;

/**
 * Extracts episode number and clean title from an AniList streaming episode
 * title (e.g. `"Episode 1 - The Journey's End"` -> `{ episodeNumber: 1, title: "The Journey's End" }`).
 */
export function parseStreamingEpisodeTitle(
  rawTitle: string | null | undefined,
  fallbackNumber: number,
): { episodeNumber: number; title: string } {
  const trimmed = rawTitle?.trim() ?? "";
  const match = /^(?:Episode|Episodio|Ep\.?)\s*(\d+)(?:\s*[-–—:]\s*(.*))?$/i.exec(trimmed);
  if (match) {
    const num = Number.parseInt(match[1] ?? "", 10);
    if (Number.isFinite(num) && num > 0) {
      return {
        episodeNumber: num,
        title: (match[2] ?? "").trim(),
      };
    }
  }
  return { episodeNumber: fallbackNumber, title: trimmed };
}

function safeEpisodeHttpsUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const upgraded = trimmed.replace(/^http:\/\//i, "https://");
  try {
    const parsed = new URL(upgraded);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Merges AniList `streamingEpisodes` metadata with known total/airing episode
 * counts into a contiguous, capped list of `SeasonEpisodeItem` entries.
 */
export function buildAnimeEpisodeItems(input: {
  totalEpisodes: number | null;
  streamingEpisodes: ReadonlyArray<{
    title?: string | null;
    thumbnail?: string | null;
    url?: string | null;
    site?: string | null;
  }>;
  nextAiringEpisode?: number | null;
}): SeasonEpisodeItem[] {
  const byEp = new Map<number, SeasonEpisodeItem>();

  for (const [index, entry] of input.streamingEpisodes.entries()) {
    const parsed = parseStreamingEpisodeTitle(entry.title, index + 1);
    const thumbnailUrl = safeEpisodeHttpsUrl(entry.thumbnail);
    const watchUrl = safeEpisodeHttpsUrl(entry.url);
    const site = entry.site?.trim() || null;

    const item: SeasonEpisodeItem = {
      episodeNumber: parsed.episodeNumber,
      title: parsed.title,
      overview: null,
      airDate: null,
      runtimeMinutes: null,
      thumbnailUrl,
      score: null,
      watchUrl,
      site,
    };

    const existing = byEp.get(parsed.episodeNumber);
    if (!existing) {
      byEp.set(parsed.episodeNumber, item);
    } else {
      const existingIsCr = existing.site?.toLowerCase().includes("crunchyroll") ?? false;
      const candidateIsCr = site?.toLowerCase().includes("crunchyroll") ?? false;
      if ((!existing.thumbnailUrl && item.thumbnailUrl) || (!existingIsCr && candidateIsCr)) {
        byEp.set(parsed.episodeNumber, item);
      }
    }
  }

  let maxStreaming = 0;
  for (const epNum of byEp.keys()) {
    if (epNum > maxStreaming) maxStreaming = epNum;
  }

  const safeTotal =
    typeof input.totalEpisodes === "number" &&
    Number.isFinite(input.totalEpisodes) &&
    input.totalEpisodes > 0
      ? Math.floor(input.totalEpisodes)
      : null;
  const safeNext =
    typeof input.nextAiringEpisode === "number" &&
    Number.isFinite(input.nextAiringEpisode) &&
    input.nextAiringEpisode > 1
      ? Math.floor(input.nextAiringEpisode) - 1
      : 0;
  const knownCap = safeTotal ?? safeNext;
  const targetCount = Math.min(200, Math.max(maxStreaming, knownCap));

  if (targetCount === 0 && byEp.size === 0) return [];

  const result: SeasonEpisodeItem[] = [];
  for (let n = 1; n <= targetCount; n += 1) {
    result.push(
      byEp.get(n) ?? {
        episodeNumber: n,
        title: "",
        overview: null,
        airDate: null,
        runtimeMinutes: null,
        thumbnailUrl: null,
        score: null,
        watchUrl: null,
        site: null,
      },
    );
  }

  const extras = [...byEp.entries()].filter(([num]) => num > targetCount).sort(([a], [b]) => a - b);
  for (const [, item] of extras) {
    if (result.length >= 200) break;
    result.push(item);
  }

  return result;
}

const NUMERIC_ID_RE = /^\d+$/;

const loadAnilistEpisodes = cache(
  async (
    idNum: number,
  ): Promise<{ totalEpisodes: number | null; episodes: SeasonEpisodeItem[] }> => {
    try {
      const raw = await anilistQuery<unknown>(
        ANILIST_EPISODES_QUERY,
        { id: idNum },
        { revalidate: 21600 },
      );
      const parsed = anilistEpisodeResponseSchema.safeParse(raw);
      const node = parsed.success
        ? (parsed.data.byMal?.media[0] ?? parsed.data.byAl?.media[0] ?? null)
        : null;
      if (!node) return { totalEpisodes: null, episodes: [] };

      return {
        totalEpisodes: node.episodes ?? null,
        episodes: buildAnimeEpisodeItems({
          totalEpisodes: node.episodes ?? null,
          streamingEpisodes: node.streamingEpisodes,
          nextAiringEpisode: node.nextAiringEpisode?.episode ?? null,
        }),
      };
    } catch (error) {
      console.warn("[anilist-episodes] failed:", error);
      return { totalEpisodes: null, episodes: [] };
    }
  },
);

/**
 * Fetches normalized episode guide items and total episode count for an anime
 * stored under either MAL ID or AniList ID. Cached 6h + deduplicated per render.
 */
export async function getAnilistEpisodes(
  sourceId: string,
): Promise<{ totalEpisodes: number | null; episodes: SeasonEpisodeItem[] }> {
  const trimmed = sourceId.trim();
  if (!NUMERIC_ID_RE.test(trimmed)) {
    return { totalEpisodes: null, episodes: [] };
  }
  const idNum = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(idNum) || idNum <= 0) {
    return { totalEpisodes: null, episodes: [] };
  }
  return loadAnilistEpisodes(idNum);
}
