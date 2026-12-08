import "server-only";

import { cache } from "react";
import { z } from "zod";
import { anilistQuery } from "@/lib/anilist/client";
import { isValidIsoCalendarDate } from "@/lib/dates";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { tmdbFetch } from "@/lib/tmdb/client";
import { tmdbImage } from "@/lib/tmdb/images";
import { tmdbDiscoverTvResponseSchema } from "@/lib/tmdb/schemas";
import { getTmdbTvNextEpisode, type TmdbEpisode } from "@/lib/tmdb/tv";
import {
  addDaysToIsoDate,
  bogotaDateKey,
  bucketScheduleItems,
  computeAiringWindowUnix,
  formatFuzzyStartDate,
  mapWithConcurrency,
} from "./transform";
import type { ScheduleItem, WeeklyScheduleData } from "./types";

const MAX_TMDB_LIBRARY_LOOKUPS = 30;
const MAX_ANILIST_LIBRARY_LOOKUPS = 50;
const MAX_DISCOVER_TMDB = 10;
const TMDB_CONCURRENCY = 6;

const anilistBatchMediaSchema = z.object({
  id: z.number(),
  idMal: z.number().nullable().optional(),
  status: z.string().nullable().optional(),
  nextAiringEpisode: z
    .object({
      episode: z.number(),
      airingAt: z.number(),
    })
    .nullable()
    .optional(),
  startDate: z
    .object({
      year: z.number().nullable().optional(),
      month: z.number().nullable().optional(),
      day: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const anilistBatchResponseSchema = z.object({
  byMal: z
    .object({
      media: z.array(anilistBatchMediaSchema).default([]),
    })
    .nullable()
    .optional(),
  byAl: z
    .object({
      media: z.array(anilistBatchMediaSchema).default([]),
    })
    .nullable()
    .optional(),
});

const anilistAiringSchedulesResponseSchema = z.object({
  Page: z
    .object({
      airingSchedules: z
        .array(
          z.object({
            episode: z.number(),
            airingAt: z.number(),
            media: z
              .object({
                id: z.number(),
                idMal: z.number().nullable().optional(),
                isAdult: z.boolean().nullable().optional(),
                popularity: z.number().nullable().optional(),
                title: z
                  .object({
                    romaji: z.string().nullable().optional(),
                    english: z.string().nullable().optional(),
                  })
                  .nullable()
                  .optional(),
                coverImage: z
                  .object({
                    large: z.string().nullable().optional(),
                  })
                  .nullable()
                  .optional(),
              })
              .nullable()
              .optional(),
          }),
        )
        .default([]),
    })
    .nullable()
    .optional(),
});

const ANILIST_BATCH_SCHEDULE_QUERY = `
  query ($ids: [Int]) {
    byMal: Page(page: 1, perPage: 50) {
      media(idMal_in: $ids, type: ANIME, isAdult: false) {
        id
        idMal
        status
        nextAiringEpisode { episode airingAt }
        startDate { year month day }
      }
    }
    byAl: Page(page: 1, perPage: 50) {
      media(id_in: $ids, type: ANIME, isAdult: false) {
        id
        idMal
        status
        nextAiringEpisode { episode airingAt }
        startDate { year month day }
      }
    }
  }
`;

const ANILIST_DISCOVER_AIRING_QUERY = `
  query ($from: Int, $to: Int) {
    Page(page: 1, perPage: 35) {
      airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, sort: [TIME]) {
        episode
        airingAt
        media {
          id
          idMal
          isAdult
          popularity
          title { romaji english }
          coverImage { large }
        }
      }
    }
  }
`;

function extractMovieReleaseDate(rawMetadata: unknown): string | null {
  if (!rawMetadata || typeof rawMetadata !== "object" || Array.isArray(rawMetadata)) return null;
  const val = (rawMetadata as Record<string, unknown>).release_date;
  return typeof val === "string" && isValidIsoCalendarDate(val) ? val : null;
}

/**
 * Loads the signed-in user's 7-day release schedule (upcoming TV episodes,
 * anime episodes, and unreleased watchlist movies) plus a curated section of
 * currently airing series and anime releasing episodes this week.
 */
const loadWeeklySchedule = cache(async (): Promise<WeeklyScheduleData> => {
  const now = new Date();
  const todayKey = bogotaDateKey(now);
  const weekEndKey = addDaysToIsoDate(todayKey, 6);
  const { fromUnix, toUnix } = computeAiringWindowUnix(now, 1800);

  // Deduplicate concurrent TMDB /tv/:id calls between personal TV & On-The-Air branches.
  const episodeMemo = new Map<string, Promise<TmdbEpisode | null>>();
  const getNextEpisodeOnce = (tvId: string): Promise<TmdbEpisode | null> => {
    const existing = episodeMemo.get(tvId);
    if (existing) return existing;
    const promise = getTmdbTvNextEpisode(tvId).catch(() => null);
    episodeMemo.set(tvId, promise);
    return promise;
  };

  const loadPersonalBranch = async () => {
    const supabase = await createClient();
    type LibraryRow = {
      id: string;
      source: string;
      source_id: string;
      kind: string;
      title: string;
      poster_url: string | null;
      status: "watching" | "watched" | "pending" | "dropped";
    };
    type PendingMovieRow = { id: string; raw_metadata: unknown };

    // Split lightweight library scan from pending-movie raw_metadata so large
    // user libraries never ship megabytes of JSONB metadata over the wire.
    const [libraryRows, pendingMovieRows] = await Promise.all([
      fetchAllRows<LibraryRow>(
        (from, to) =>
          supabase
            .from("media_items")
            .select("id, source, source_id, kind, title, poster_url, status")
            .order("updated_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: LibraryRow[] | null;
            error: { message: string } | null;
          }>,
      ).catch(() => [] as LibraryRow[]),
      fetchAllRows<PendingMovieRow>(
        (from, to) =>
          supabase
            .from("media_items")
            .select("id, raw_metadata")
            .eq("source", "tmdb")
            .eq("kind", "movie")
            .eq("status", "pending")
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: PendingMovieRow[] | null;
            error: { message: string } | null;
          }>,
      ).catch(() => [] as PendingMovieRow[]),
    ]);

    const pendingMovieMetaById = new Map<string, unknown>();
    for (const row of pendingMovieRows) {
      pendingMovieMetaById.set(row.id, row.raw_metadata);
    }

    // Prioritize "watching" over "pending" before applying API lookup caps.
    const activeRows = libraryRows
      .filter((r) => r.status === "watching" || r.status === "pending")
      .sort((a, b) => {
        if (a.status === b.status) return 0;
        return a.status === "watching" ? -1 : 1;
      });
    const activeTvRows = activeRows
      .filter((r) => r.source === "tmdb" && r.kind === "tv")
      .slice(0, MAX_TMDB_LIBRARY_LOOKUPS);
    const activeMovieRows = activeRows.filter(
      (r) => r.source === "tmdb" && r.kind === "movie" && r.status === "pending",
    );
    const activeAnimeRows = activeRows
      .filter((r) => r.source === "anilist" && r.kind === "anime")
      .slice(0, MAX_ANILIST_LIBRARY_LOOKUPS);

    const animeIds = activeAnimeRows
      .map((r) => Number.parseInt(r.source_id, 10))
      .filter((n) => Number.isFinite(n) && n > 0);

    const [tvEpisodes, anilistBatchRaw] = await Promise.all([
      mapWithConcurrency(activeTvRows, TMDB_CONCURRENCY, async (row) => ({
        row,
        ep: await getNextEpisodeOnce(row.source_id),
      })),
      animeIds.length > 0
        ? anilistQuery<unknown>(
            ANILIST_BATCH_SCHEDULE_QUERY,
            { ids: animeIds },
            { revalidate: 1800 },
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    return {
      libraryRows,
      pendingMovieMetaById,
      activeMovieRows,
      activeAnimeRows,
      tvEpisodes,
      anilistBatchRaw,
    };
  };

  const loadTmdbOnAirBranch = async () => {
    const raw = await tmdbFetch<unknown>("/tv/on_the_air", {
      query: { page: 1 },
      revalidate: 3600,
    }).catch(() => null);
    const parsed = raw ? tmdbDiscoverTvResponseSchema.safeParse(raw) : null;
    if (!parsed?.success) return [];

    // Fetch a few extra candidates so deduplicating against personal TV rows
    // still leaves up to MAX_DISCOVER_TMDB fresh series without waiting for Supabase.
    const candidates = parsed.data.results.slice(0, MAX_DISCOVER_TMDB + 4);
    return mapWithConcurrency(candidates, TMDB_CONCURRENCY, async (tv) => ({
      tv,
      ep: await getNextEpisodeOnce(String(tv.id)),
    }));
  };

  const [personal, anilistDiscoverRaw, resolvedOnAir] = await Promise.all([
    loadPersonalBranch(),
    anilistQuery<unknown>(
      ANILIST_DISCOVER_AIRING_QUERY,
      { from: fromUnix, to: toUnix },
      { revalidate: 1800 },
    ).catch(() => null),
    loadTmdbOnAirBranch(),
  ]);

  const allLibraryByKey = new Map<
    string,
    { id: string; status: "watching" | "watched" | "pending" | "dropped" }
  >();
  for (const row of personal.libraryRows) {
    allLibraryByKey.set(`${row.source}:${row.kind}:${row.source_id}`, {
      id: row.id,
      status: row.status,
    });
  }

  const myItems: ScheduleItem[] = [];
  const personalKeys = new Set<string>();

  for (const { row, ep } of personal.tvEpisodes) {
    if (!ep?.airDate || !isValidIsoCalendarDate(ep.airDate) || ep.airDate < todayKey) continue;
    const status = row.status === "watching" || row.status === "pending" ? row.status : null;
    personalKeys.add(`tmdb:tv:${row.source_id}`);
    myItems.push({
      key: `my-tmdb-tv-${row.id}`,
      source: "tmdb",
      kind: "tv",
      sourceId: row.source_id,
      title: row.title,
      posterUrl: row.poster_url,
      dateKey: ep.airDate,
      airDateIso: `${ep.airDate}T12:00:00-05:00`,
      hasExactTime: false,
      seasonNumber: ep.seasonNumber,
      episodeNumber: ep.episodeNumber,
      episodeName: ep.name,
      inLibraryStatus: status,
      href: `/library/${row.id}`,
    });
  }

  for (const row of personal.activeMovieRows) {
    const releaseDate = extractMovieReleaseDate(personal.pendingMovieMetaById.get(row.id));
    if (!releaseDate || releaseDate < todayKey) continue;
    personalKeys.add(`tmdb:movie:${row.source_id}`);
    myItems.push({
      key: `my-tmdb-movie-${row.id}`,
      source: "tmdb",
      kind: "movie",
      sourceId: row.source_id,
      title: row.title,
      posterUrl: row.poster_url,
      dateKey: releaseDate,
      airDateIso: `${releaseDate}T12:00:00-05:00`,
      hasExactTime: false,
      seasonNumber: null,
      episodeNumber: null,
      episodeName: null,
      inLibraryStatus: "pending",
      href: `/library/${row.id}`,
    });
  }

  const parsedAnilistBatch = personal.anilistBatchRaw
    ? anilistBatchResponseSchema.safeParse(personal.anilistBatchRaw)
    : null;
  if (parsedAnilistBatch?.success) {
    const byId = new Map<string, z.infer<typeof anilistBatchMediaSchema>>();
    for (const m of parsedAnilistBatch.data.byMal?.media ?? []) {
      if (m.idMal) byId.set(String(m.idMal), m);
      byId.set(String(m.id), m);
    }
    for (const m of parsedAnilistBatch.data.byAl?.media ?? []) {
      byId.set(String(m.id), m);
      if (m.idMal && !byId.has(String(m.idMal))) byId.set(String(m.idMal), m);
    }

    for (const row of personal.activeAnimeRows) {
      const media = byId.get(row.source_id);
      if (!media) continue;
      const status = row.status === "watching" || row.status === "pending" ? row.status : null;

      if (media.nextAiringEpisode && Number.isFinite(media.nextAiringEpisode.airingAt)) {
        const airDate = new Date(media.nextAiringEpisode.airingAt * 1000);
        if (Number.isNaN(airDate.getTime())) continue;
        const dateKey = bogotaDateKey(airDate);
        if (dateKey >= todayKey) {
          personalKeys.add(`anilist:anime:${row.source_id}`);
          myItems.push({
            key: `my-anilist-${row.id}`,
            source: "anilist",
            kind: "anime",
            sourceId: row.source_id,
            title: row.title,
            posterUrl: row.poster_url,
            dateKey,
            airDateIso: airDate.toISOString(),
            hasExactTime: true,
            seasonNumber: null,
            episodeNumber: media.nextAiringEpisode.episode,
            episodeName: null,
            inLibraryStatus: status,
            href: `/library/${row.id}`,
          });
        }
      } else {
        const startDate = formatFuzzyStartDate(media.startDate);
        if (startDate && startDate >= todayKey) {
          personalKeys.add(`anilist:anime:${row.source_id}`);
          myItems.push({
            key: `my-anilist-${row.id}`,
            source: "anilist",
            kind: "anime",
            sourceId: row.source_id,
            title: row.title,
            posterUrl: row.poster_url,
            dateKey: startDate,
            airDateIso: `${startDate}T12:00:00-05:00`,
            hasExactTime: false,
            seasonNumber: null,
            episodeNumber: 1,
            episodeName: null,
            inLibraryStatus: status,
            href: `/library/${row.id}`,
          });
        }
      }
    }
  }

  const discoverItems: ScheduleItem[] = [];
  const seenDiscoverKeys = new Set<string>();

  const parsedDiscoverAni = anilistDiscoverRaw
    ? anilistAiringSchedulesResponseSchema.safeParse(anilistDiscoverRaw)
    : null;
  if (parsedDiscoverAni?.success) {
    let animeCount = 0;
    for (const entry of parsedDiscoverAni.data.Page?.airingSchedules ?? []) {
      const m = entry.media;
      if (!m || m.isAdult || (m.popularity ?? 0) < 5000) continue;
      if (!Number.isFinite(entry.airingAt)) continue;
      const sourceId = String(m.idMal ?? m.id);
      const itemKey = `anilist:anime:${sourceId}`;
      const altKey = `anilist:anime:${m.id}`;
      if (personalKeys.has(itemKey) || personalKeys.has(altKey) || seenDiscoverKeys.has(itemKey)) {
        continue;
      }

      const airDate = new Date(entry.airingAt * 1000);
      if (Number.isNaN(airDate.getTime())) continue;
      const dateKey = bogotaDateKey(airDate);
      if (dateKey < todayKey || dateKey > weekEndKey) continue;

      const title = (m.title?.english ?? m.title?.romaji)?.trim();
      if (!title) continue;

      seenDiscoverKeys.add(itemKey);
      const match = allLibraryByKey.get(itemKey) ?? allLibraryByKey.get(altKey);
      const libStatus =
        match && (match.status === "watching" || match.status === "pending") ? match.status : null;

      discoverItems.push({
        key: `disc-${itemKey}`,
        source: "anilist",
        kind: "anime",
        sourceId,
        title,
        posterUrl: m.coverImage?.large ?? null,
        dateKey,
        airDateIso: airDate.toISOString(),
        hasExactTime: true,
        seasonNumber: null,
        episodeNumber: entry.episode,
        episodeName: null,
        inLibraryStatus: libStatus,
        href: match ? `/library/${match.id}` : `/library/title/anilist/anime/${sourceId}`,
      });
      animeCount += 1;
      if (animeCount >= 14) break;
    }
  }

  let tmdbDiscoverCount = 0;
  for (const { tv, ep } of resolvedOnAir) {
    const itemKey = `tmdb:tv:${tv.id}`;
    if (personalKeys.has(itemKey) || seenDiscoverKeys.has(itemKey)) continue;
    if (
      !ep?.airDate ||
      !isValidIsoCalendarDate(ep.airDate) ||
      ep.airDate < todayKey ||
      ep.airDate > weekEndKey
    ) {
      continue;
    }
    seenDiscoverKeys.add(itemKey);

    const match = allLibraryByKey.get(itemKey);
    const libStatus =
      match && (match.status === "watching" || match.status === "pending") ? match.status : null;

    discoverItems.push({
      key: `disc-${itemKey}`,
      source: "tmdb",
      kind: "tv",
      sourceId: String(tv.id),
      title: tv.name,
      posterUrl: tmdbImage(tv.poster_path, "w342"),
      dateKey: ep.airDate,
      airDateIso: `${ep.airDate}T12:00:00-05:00`,
      hasExactTime: false,
      seasonNumber: ep.seasonNumber,
      episodeNumber: ep.episodeNumber,
      episodeName: ep.name,
      inLibraryStatus: libStatus,
      href: match ? `/library/${match.id}` : `/library/title/tmdb/tv/${tv.id}`,
    });
    tmdbDiscoverCount += 1;
    if (tmdbDiscoverCount >= MAX_DISCOVER_TMDB) break;
  }

  const myBuckets = bucketScheduleItems(myItems, todayKey);
  const discoverBuckets = bucketScheduleItems(discoverItems, todayKey);

  const totalMyThisWeek = myBuckets.weekDays.reduce((acc, d) => acc + d.items.length, 0);
  const totalDiscoverThisWeek = discoverBuckets.weekDays.reduce(
    (acc, d) => acc + d.items.length,
    0,
  );

  return {
    todayKey,
    myWeekDays: myBuckets.weekDays,
    myUpcomingLater: myBuckets.upcomingLater,
    discoverWeekDays: discoverBuckets.weekDays,
    totalMyThisWeek,
    totalDiscoverThisWeek,
  };
});

export async function getWeeklySchedule(): Promise<WeeklyScheduleData> {
  return loadWeeklySchedule();
}
