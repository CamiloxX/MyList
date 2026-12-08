import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockRevalidatePath,
  mockGetUser,
  mockFrom,
  mockEvaluateAndPersist,
  mockGetTmdbTvSeasons,
  mockGetTmdbTvAiringStatus,
  mockGetJikanAiringStatus,
  mockGetWatchProvidersForTitle,
  mockGetAnilistStreamingProviders,
} = vi.hoisted(() => ({
  mockRevalidatePath: vi.fn(),
  mockGetUser: vi.fn(),
  mockFrom: vi.fn(),
  mockEvaluateAndPersist: vi.fn().mockResolvedValue([]),
  mockGetTmdbTvSeasons: vi.fn(),
  mockGetTmdbTvAiringStatus: vi.fn().mockResolvedValue("unknown"),
  mockGetJikanAiringStatus: vi.fn().mockResolvedValue("unknown"),
  mockGetWatchProvidersForTitle: vi.fn(),
  mockGetAnilistStreamingProviders: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: mockGetUser },
    from: mockFrom,
  })),
  createServiceRoleClient: vi.fn(),
}));

vi.mock("@/features/badges/evaluator", () => ({
  evaluateAndPersist: mockEvaluateAndPersist,
}));

vi.mock("@/lib/tmdb/tv", () => ({
  getTmdbTvSeasons: mockGetTmdbTvSeasons,
  getTmdbTvAiringStatus: mockGetTmdbTvAiringStatus,
  getTmdbSeasonEpisodes: vi.fn().mockResolvedValue([]),
  getTmdbTvNextEpisode: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/jikan/airing", () => ({
  getJikanAiringStatus: mockGetJikanAiringStatus,
}));

vi.mock("@/lib/tmdb/discover", () => ({
  getWatchProvidersForTitle: mockGetWatchProvidersForTitle,
  discoverMovies: vi.fn().mockResolvedValue([]),
  discoverTv: vi.fn().mockResolvedValue([]),
  getTrending: vi.fn().mockResolvedValue([]),
  getMovieGenres: vi.fn().mockResolvedValue([]),
  getTvGenres: vi.fn().mockResolvedValue([]),
  getMovieRecommendations: vi.fn().mockResolvedValue([]),
  getTvRecommendations: vi.fn().mockResolvedValue([]),
  getWatchProviders: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/anilist/streaming", () => ({
  getAnilistStreamingProviders: mockGetAnilistStreamingProviders,
}));

import { selectTopWorksPreservingLibrary } from "@/features/credits/transform";
import {
  addToLibrary,
  resolveMediaWatchUrl,
  setEpisodesWatched,
  setTvSeasonEpisodeProgress,
  unmarkSeasonWatched,
} from "@/features/library/actions";
import {
  computeEffectiveSeasonWatched,
  computeTvTotalProgress,
} from "@/features/library/episode-progress";
import { watchEntrySchema } from "@/features/library/schemas";
import { parseGenre } from "@/features/library-v2/data";
import { isValidTitleTarget } from "@/features/library-v2/preview-data";
import { getWatchOrder } from "@/features/library-v2/watch-order";
import {
  addDaysToIsoDate,
  computeAiringWindowUnix,
  formatFuzzyStartDate,
  mapWithConcurrency,
} from "@/features/schedule/transform";
import {
  normalizeAnimeSimilar,
  normalizeTmdbMovieSimilar,
  normalizeTmdbTvSimilar,
} from "@/features/similar/transform";
import {
  aggregateActivityStats,
  aggregateTopRatedFromRows,
  aggregateYearlyStatsFromRows,
  buildStatsAggregatesFromHistory,
  computeStreaks,
  estimateEntryMinutes,
} from "@/features/stats/queries";
import {
  bogotaDateIso,
  bogotaYear,
  bogotaYearMonth,
  formatWatchedOn,
  isValidIsoCalendarDate,
  monthNameByIndex,
  parseYearMonth,
  shiftYearMonth,
  yearMonthRange,
  yearRange,
} from "@/lib/dates";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

describe("dates & calendar validation hardening", () => {
  it("validates real ISO calendar dates including leap years and rejects rollovers", () => {
    expect(isValidIsoCalendarDate("2024-02-29")).toBe(true);
    expect(isValidIsoCalendarDate("2026-02-29")).toBe(false);
    expect(isValidIsoCalendarDate("2026-02-30")).toBe(false);
    expect(isValidIsoCalendarDate("2026-04-31")).toBe(false);
    expect(isValidIsoCalendarDate("2026-13-01")).toBe(false);
  });

  it("rejects impossible calendar dates in watchEntrySchema", () => {
    const base = {
      mediaItemId: "550e8400-e29b-41d4-a716-446655440000",
    };
    expect(watchEntrySchema.safeParse({ ...base, watchedOn: "2024-02-29" }).success).toBe(true);
    expect(watchEntrySchema.safeParse({ ...base, watchedOn: "2026-02-29" }).success).toBe(false);
    expect(watchEntrySchema.safeParse({ ...base, watchedOn: "2026-02-30" }).success).toBe(false);
  });

  it("handles 2-digit years and non-finite shifts without 1900+ rollover or crashes", () => {
    const parsed = parseYearMonth("0050-05");
    expect(parsed?.getFullYear()).toBe(50);
    expect(yearMonthRange("0050-05")).toEqual({
      start: "0050-05-01",
      endExclusive: "0050-06-01",
    });
    expect(shiftYearMonth("0050-05", 1)).toBe("0050-06");
    expect(shiftYearMonth("2026-05", Number.NaN)).toBe("2026-05");
  });

  it("returns invalid watched_on dates as-is and guards monthNameByIndex / yearRange", () => {
    expect(formatWatchedOn("2026-02-29", "es")).toBe("2026-02-29");
    expect(monthNameByIndex(-1, "es")).toBe("");
    expect(monthNameByIndex(12, "en")).toBe("");
    expect(monthNameByIndex(Number.NaN, "es")).toBe("");
    expect(yearRange(Number.NaN).start).toMatch(/^\d{4}-01-01$/);
    expect(yearRange(999)).toEqual({ start: "0999-01-01", endExclusive: "1000-01-01" });
  });

  it("computes America/Bogota date, month, and year across UTC midnight", () => {
    // 2027-01-01T02:30:00Z is 2026-12-31 21:30 in Bogota (UTC-5)
    const instant = new Date("2027-01-01T02:30:00Z");
    expect(bogotaDateIso(instant)).toBe("2026-12-31");
    expect(bogotaYearMonth(instant)).toBe("2026-12");
    expect(bogotaYear(instant)).toBe(2026);
  });
});

describe("stats aggregations & streak hardening", () => {
  it("estimates watch minutes consistently across 0, negative, NaN, and null runtimes", () => {
    expect(estimateEntryMinutes("tv", 0)).toBe(22);
    expect(estimateEntryMinutes("anime", -5)).toBe(22);
    expect(estimateEntryMinutes("tv", Number.NaN)).toBe(22);
    expect(estimateEntryMinutes("tv", 45)).toBe(45);
    expect(estimateEntryMinutes("movie", 0)).toBe(0);
    expect(estimateEntryMinutes("movie", null)).toBe(0);
    expect(estimateEntryMinutes("movie", 120)).toBe(120);
  });

  it("computes streaks safely across leap years and ignores malformed date strings", () => {
    const res = computeStreaks(
      new Set(["2024-02-28", "2024-02-29", "2024-03-01", "not-a-date", "2026-02-30"]),
      "2024-03-02",
    );
    expect(res).toEqual({ current: 3, longest: 3 });

    const invalidToday = computeStreaks(new Set(["2026-05-01", "2026-05-02"]), "bad");
    expect(invalidToday).toEqual({ current: 0, longest: 2 });
  });

  it("unifies overview, top-rated, activity, and yearly stats in buildStatsAggregatesFromHistory", () => {
    const out = buildStatsAggregatesFromHistory({
      entries: [
        {
          watched_on: "2025-12-31",
          rating: 8,
          media_items: {
            id: "m1",
            title: "Alpha",
            poster_url: null,
            kind: "movie",
            year: 2020,
            runtime_minutes: 120,
            genres: [18],
          },
        },
        {
          watched_on: "2026-05-01",
          rating: 10,
          media_items: {
            id: "m2",
            title: "Beta",
            poster_url: null,
            kind: "tv",
            year: 2025,
            runtime_minutes: 0,
            genres: [35],
          },
        },
        {
          watched_on: "2026-05-02",
          rating: 7,
          media_items: {
            id: "m2",
            title: "Beta",
            poster_url: null,
            kind: "tv",
            year: 2025,
            runtime_minutes: 0,
            genres: [35],
          },
        },
      ],
      visitDates: ["2026-05-03"],
      year: 2026,
      locale: "es",
      today: "2026-05-03",
    });

    expect(out.overview).toEqual({
      totalEntries: 3,
      totalHours: 2.7,
      hoursByKind: { movie: 2, tv: 0.7, anime: 0 },
    });
    expect(out.topRated.map((x) => [x.id, x.bestRating])).toEqual([
      ["m2", 10],
      ["m1", 8],
    ]);
    expect(out.topOfYear.map((x) => x.id)).toEqual(["m2"]);
    expect(out.activity.currentStreak).toBe(3);
    expect(out.activity.longestStreak).toBe(3);
    expect(out.yearly).toHaveLength(2);
    expect(out.yearly[1]?.dominantGenre).toBe("Comedia");
  });

  it("guards aggregateTopRatedFromRows, aggregateActivityStats, and aggregateYearlyStatsFromRows edge cases", () => {
    expect(
      aggregateTopRatedFromRows(
        [
          {
            rating: Number.NaN,
            media_items: { id: "a", title: "A", poster_url: null, kind: "movie", year: 2020 },
          },
        ],
        0,
      ),
    ).toEqual([]);
    expect(
      aggregateYearlyStatsFromRows(
        [
          {
            watched_on: "invalid-date",
            media_items: { kind: "movie", runtime_minutes: 90, genres: [] },
          },
        ],
        "es",
      ),
    ).toEqual([]);
    const activity = aggregateActivityStats(["bad"], [], "2026-05-09");
    expect(activity.activeDays).toBe(0);
    expect(activity.days).toHaveLength(53 * 7);
  });
});

describe("episode progress, library-v2, schedule, credits, similar, and pagination hardening", () => {
  it("never lets TV watched episodes exceed total episodes on zero-episode seasons", () => {
    expect(
      computeEffectiveSeasonWatched({
        seasonNumber: 2,
        seasonEpisodeCount: 0,
        watchedSeasonNumbers: new Set(),
        seasonProgress: { "2": 4 },
      }),
    ).toBe(0);

    expect(
      computeTvTotalProgress({
        seasons: [
          { season_number: 1, episode_count: 10 },
          { season_number: 2, episode_count: 0 },
        ],
        watchedSeasonNumbers: new Set([1]),
        seasonProgress: { "2": 4 },
      }),
    ).toEqual({
      totalEpisodes: 10,
      watchedEpisodes: 10,
      allSeasonsComplete: true,
    });
  });

  it("validates parseGenre, isValidTitleTarget, and getWatchOrder inputs strictly", async () => {
    expect(parseGenre("movie:18")).toEqual({ kind: "movie", id: 18 });
    expect(parseGenre("movie:0")).toBeNull();
    expect(parseGenre("movie:-5")).toBeNull();
    expect(parseGenre("movie:18foo")).toBeNull();
    expect(parseGenre("movie:18:extra")).toBeNull();

    expect(isValidTitleTarget("tmdb", "movie", "693134")).toBe(true);
    expect(isValidTitleTarget("tmdb", "anime", "693134")).toBe(false);
    expect(isValidTitleTarget("anilist", "movie", "693134")).toBe(false);
    expect(isValidTitleTarget("tmdb", "movie", "../etc")).toBe(false);
    expect(isValidTitleTarget("tmdb", "movie", "0")).toBe(false);

    await expect(getWatchOrder("tmdb", "movie", "../bad")).resolves.toBeNull();
    await expect(getWatchOrder("tmdb", "movie", "0")).resolves.toBeNull();
  });

  it("hardens schedule transform edge cases (Feb 30, NaN bucket/limit)", async () => {
    expect(addDaysToIsoDate("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDaysToIsoDate("2026-05-01", Number.NaN)).toBe("2026-05-01");
    expect(formatFuzzyStartDate({ year: 2026, month: 2, day: 30 })).toBeNull();
    expect(formatFuzzyStartDate({ year: 2024, month: 2, day: 29 })).toBe("2024-02-29");

    const window = computeAiringWindowUnix(new Date("invalid"), Number.NaN);
    expect(Number.isFinite(window.fromUnix)).toBe(true);
    expect(window.toUnix - window.fromUnix).toBe(7 * 86400);

    await expect(mapWithConcurrency([1, 2, 3], Number.NaN, async (n) => n * 10)).resolves.toEqual([
      10, 20, 30,
    ]);
  });

  it("respects limit <= 0 in similar and credits normalizers", () => {
    expect(normalizeTmdbMovieSimilar([{ media_type: "movie", id: 2, title: "X" }], "1", 0)).toEqual(
      [],
    );
    expect(normalizeTmdbTvSimilar([{ media_type: "tv", id: 2, name: "Y" }], "1", -2)).toEqual([]);
    expect(
      normalizeAnimeSimilar(
        [{ mal_id: 2, title: "Z", genres: [], studios: [], images: {} }],
        "1",
        0,
      ),
    ).toEqual([]);
    expect(selectTopWorksPreservingLibrary([], [], 0)).toEqual({
      works: [],
      watchedCount: 0,
      inLibraryCount: 0,
    });
  });

  it("paginates fetchAllRows across 1000-row pages and surfaces errors", async () => {
    const pages = [
      Array.from({ length: 1000 }, (_, i) => i),
      Array.from({ length: 5 }, (_, i) => 1000 + i),
    ];
    let calls = 0;
    const rows = await fetchAllRows<number>(async () => {
      const data = pages[calls] ?? [];
      calls += 1;
      return { data, error: null };
    });
    expect(calls).toBe(2);
    expect(rows).toHaveLength(1005);

    await expect(
      fetchAllRows(async () => ({ data: null, error: { message: "boom" } })),
    ).rejects.toThrow("boom");
  });
});

describe("library Server Actions bug fixes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  });

  it("addToLibrary updates metadata in place without overwriting status when title already exists", async () => {
    const updateEq = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn().mockReturnValue({ eq: updateEq });
    const insertMock = vi.fn();

    mockFrom.mockImplementation((table: string) => {
      if (table !== "media_items") throw new Error(`Unexpected table ${table}`);
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: vi
                    .fn()
                    .mockResolvedValue({ data: { id: "existing-id" }, error: null }),
                }),
              }),
            }),
          }),
        }),
        update: updateMock,
        insert: insertMock,
      };
    });

    const result = await addToLibrary({
      source: "tmdb",
      sourceId: "76479",
      kind: "tv",
      title: "The Boys",
      genres: [10765],
    });

    expect(result).toEqual({ ok: true, newBadges: [] });
    expect(insertMock).not.toHaveBeenCalled();
    expect(updateMock).toHaveBeenCalledTimes(1);
    const patch = updateMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(patch).not.toHaveProperty("status");
    expect(patch).not.toHaveProperty("notify_episodes");
    expect(mockGetTmdbTvAiringStatus).not.toHaveBeenCalled();
  });

  it("setEpisodesWatched handles episode_count = 0 without forcing progress to 0", async () => {
    const updateEq = vi.fn().mockResolvedValue({ error: null });
    const updateMock = vi.fn().mockReturnValue({ eq: updateEq });

    mockFrom.mockImplementation((table: string) => {
      if (table === "media_items") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { kind: "anime", episode_count: 0, status: "pending" },
                error: null,
              }),
            }),
          }),
          update: updateMock,
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const result = await setEpisodesWatched({
      mediaItemId: "550e8400-e29b-41d4-a716-446655440000",
      count: 5,
    });

    expect(result).toEqual({
      ok: true,
      data: { episodesWatched: 5, status: "watching" },
      newBadges: [],
    });
  });

  it("setTvSeasonEpisodeProgress enforces authoritative TMDB season episode count over client count", async () => {
    mockGetTmdbTvSeasons.mockResolvedValue([
      { id: 1, season_number: 1, name: "Season 1", episode_count: 10 },
    ]);

    const watchInsertMock = vi.fn().mockResolvedValue({ error: null });
    const mediaUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const mediaUpdateMock = vi.fn().mockReturnValue({ eq: mediaUpdateEq });

    mockFrom.mockImplementation((table: string) => {
      if (table === "media_items") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  id: "550e8400-e29b-41d4-a716-446655440000",
                  source: "tmdb",
                  source_id: "1396",
                  kind: "tv",
                  status: "pending",
                  episode_count: 10,
                  raw_metadata: {},
                },
                error: null,
              }),
            }),
          }),
          update: mediaUpdateMock,
        };
      }
      if (table === "watch_entries") {
        return {
          select: () => ({
            eq: () => ({
              not: vi.fn().mockResolvedValue({ data: [] }),
            }),
          }),
          insert: watchInsertMock,
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    // Malicious/stale client claims seasonTotalEpisodes=3 and watchedCount=3 while TMDB has 10.
    const result = await setTvSeasonEpisodeProgress({
      mediaItemId: "550e8400-e29b-41d4-a716-446655440000",
      seasonNumber: 1,
      watchedCount: 3,
      seasonTotalEpisodes: 3,
    });

    expect(result).toEqual({
      ok: true,
      data: { seasonWatchedCount: 3, totalWatchedEpisodes: 3, status: "watching" },
      newBadges: [],
    });
    // Must NOT mark the full 10-episode season as watched in watch_entries.
    expect(watchInsertMock).not.toHaveBeenCalled();
  });

  it("unmarkSeasonWatched requires auth and resets status when all episodes are cleared", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    const signedOut = await unmarkSeasonWatched({
      mediaItemId: "550e8400-e29b-41d4-a716-446655440000",
      seasonNumber: 1,
    });
    expect(signedOut.ok).toBe(false);

    mockGetTmdbTvSeasons.mockResolvedValue([
      { id: 1, season_number: 1, name: "Season 1", episode_count: 8 },
    ]);
    const mediaUpdateEq = vi.fn().mockResolvedValue({ error: null });
    const mediaUpdateMock = vi.fn().mockReturnValue({ eq: mediaUpdateEq });

    mockFrom.mockImplementation((table: string) => {
      if (table === "watch_entries") {
        return {
          delete: () => ({
            eq: () => ({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          }),
          select: () => ({
            eq: () => ({
              not: vi.fn().mockResolvedValue({ data: [] }),
            }),
          }),
        };
      }
      if (table === "media_items") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: {
                  source_id: "1396",
                  status: "watched",
                  raw_metadata: { season_progress: { "1": 8 } },
                },
                error: null,
              }),
            }),
          }),
          update: mediaUpdateMock,
        };
      }
      throw new Error(`Unexpected table ${table}`);
    });

    const res = await unmarkSeasonWatched({
      mediaItemId: "550e8400-e29b-41d4-a716-446655440000",
      seasonNumber: 1,
    });
    expect(res).toEqual({ ok: true });
    expect(mediaUpdateMock).toHaveBeenCalledWith({
      raw_metadata: {},
      episodes_watched: 0,
      status: "pending",
    });
  });

  it("resolveMediaWatchUrl uses prefetched providers without triggering redundant API calls", async () => {
    const url = await resolveMediaWatchUrl(
      { source: "tmdb", source_id: "100", kind: "movie", title: "Dune" },
      {
        type: "tmdb",
        data: {
          link: "https://www.themoviedb.org/movie/100/watch",
          flatrate: [{ provider_id: 8, provider_name: "Netflix", logo_path: "/n.png" }],
        },
      },
    );
    expect(url).toBe("https://www.netflix.com/search?q=Dune");
    expect(mockGetWatchProvidersForTitle).not.toHaveBeenCalled();
  });
});
