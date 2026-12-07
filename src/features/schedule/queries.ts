import "server-only";

import { z } from "zod";
import { anilistQuery } from "@/lib/anilist/client";
import { createClient } from "@/lib/supabase/server";
import { tmdbFetch } from "@/lib/tmdb/client";
import { tmdbImage } from "@/lib/tmdb/images";
import { tmdbDiscoverTvResponseSchema } from "@/lib/tmdb/schemas";
import { getTmdbTvNextEpisode } from "@/lib/tmdb/tv";
import {
  addDaysToIsoDate,
  bogotaDateKey,
  bucketScheduleItems,
  formatFuzzyStartDate,
} from "./transform";
import type { ScheduleItem, WeeklyScheduleData } from "./types";

const MAX_TMDB_LIBRARY_LOOKUPS = 30;
const MAX_ANILIST_LIBRARY_LOOKUPS = 50;
const MAX_DISCOVER_TMDB = 10;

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
  if (typeof val !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return null;
  return val;
}

/**
 * Loads the signed-in user's 7-day release schedule (upcoming TV episodes,
 * anime episodes, and unreleased watchlist movies) plus a curated section of
 * currently airing series and anime releasing episodes this week.
 */
export async function getWeeklySchedule(): Promise<WeeklyScheduleData> {
  const now = new Date();
  const todayKey = bogotaDateKey(now);
  const weekEndKey = addDaysToIsoDate(todayKey, 6);

  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("media_items")
    .select("id, source, source_id, kind, title, poster_url, status, raw_metadata");

  const libraryRows = rows ?? [];
  const allLibraryByKey = new Map<
    string,
    { id: string; status: "watching" | "watched" | "pending" | "dropped" }
  >();
  for (const row of libraryRows) {
    allLibraryByKey.set(`${row.source}:${row.kind}:${row.source_id}`, {
      id: row.id,
      status: row.status,
    });
  }

  const activeRows = libraryRows.filter((r) => r.status === "watching" || r.status === "pending");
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

  const fromUnix = Math.floor(now.getTime() / 1000) - 3600;
  const toUnix = fromUnix + 7 * 86400;

  const [tvEpisodes, anilistBatchRaw, anilistDiscoverRaw, tmdbOnTheAirRaw] = await Promise.all([
    Promise.all(
      activeTvRows.map(async (row) => {
        const ep = await getTmdbTvNextEpisode(row.source_id).catch(() => null);
        return { row, ep };
      }),
    ),
    animeIds.length > 0
      ? anilistQuery<unknown>(
          ANILIST_BATCH_SCHEDULE_QUERY,
          { ids: animeIds },
          { revalidate: 1800 },
        ).catch(() => null)
      : Promise.resolve(null),
    anilistQuery<unknown>(
      ANILIST_DISCOVER_AIRING_QUERY,
      { from: fromUnix, to: toUnix },
      { revalidate: 1800 },
    ).catch(() => null),
    tmdbFetch<unknown>("/tv/on_the_air", { query: { page: 1 }, revalidate: 3600 }).catch(
      () => null,
    ),
  ]);

  const myItems: ScheduleItem[] = [];
  const personalKeys = new Set<string>();

  for (const { row, ep } of tvEpisodes) {
    if (!ep?.airDate || ep.airDate < todayKey) continue;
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

  for (const row of activeMovieRows) {
    const releaseDate = extractMovieReleaseDate(row.raw_metadata);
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

  const parsedAnilistBatch = anilistBatchRaw
    ? anilistBatchResponseSchema.safeParse(anilistBatchRaw)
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

    for (const row of activeAnimeRows) {
      const media = byId.get(row.source_id);
      if (!media) continue;
      const status = row.status === "watching" || row.status === "pending" ? row.status : null;

      if (media.nextAiringEpisode) {
        const airDate = new Date(media.nextAiringEpisode.airingAt * 1000);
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
      const sourceId = String(m.idMal ?? m.id);
      const itemKey = `anilist:anime:${sourceId}`;
      const altKey = `anilist:anime:${m.id}`;
      if (personalKeys.has(itemKey) || personalKeys.has(altKey) || seenDiscoverKeys.has(itemKey)) {
        continue;
      }

      const airDate = new Date(entry.airingAt * 1000);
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

  const parsedOnAir = tmdbOnTheAirRaw
    ? tmdbDiscoverTvResponseSchema.safeParse(tmdbOnTheAirRaw)
    : null;
  if (parsedOnAir?.success) {
    const candidates = parsedOnAir.data.results
      .filter((tv) => !personalKeys.has(`tmdb:tv:${tv.id}`))
      .slice(0, MAX_DISCOVER_TMDB);
    const resolvedOnAir = await Promise.all(
      candidates.map(async (tv) => {
        const ep = await getTmdbTvNextEpisode(String(tv.id)).catch(() => null);
        return { tv, ep };
      }),
    );

    for (const { tv, ep } of resolvedOnAir) {
      if (!ep?.airDate || ep.airDate < todayKey || ep.airDate > weekEndKey) continue;
      const itemKey = `tmdb:tv:${tv.id}`;
      if (seenDiscoverKeys.has(itemKey)) continue;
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
    }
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
}
