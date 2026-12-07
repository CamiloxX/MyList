import { describe, expect, it } from "vitest";
import {
  computeEffectiveSeasonWatched,
  computeTvTotalProgress,
  readSeasonProgressMap,
  writeSeasonProgressToMetadata,
} from "@/features/library/episode-progress";
import { buildAnimeEpisodeItems, parseStreamingEpisodeTitle } from "@/lib/anilist/episodes";

describe("TV season episode progress helpers", () => {
  it("reads and writes sanitized season_progress maps without disturbing other metadata", () => {
    const meta = { backdrop_path: "/bg.jpg", overview: "Hola" };
    const updated = writeSeasonProgressToMetadata(meta, { "1": 5, "2": 0, "-1": 3 });

    expect(updated).toEqual({
      backdrop_path: "/bg.jpg",
      overview: "Hola",
      season_progress: { "1": 5 },
    });
    expect(readSeasonProgressMap(updated)).toEqual({ "1": 5 });

    const cleared = writeSeasonProgressToMetadata(updated, { "1": 0 });
    expect(cleared).toEqual({ backdrop_path: "/bg.jpg", overview: "Hola" });
    expect(readSeasonProgressMap(cleared)).toEqual({});
  });

  it("computes effective watched episodes and whole-series completion accurately", () => {
    const seasons = [
      { season_number: 1, episode_count: 7 },
      { season_number: 2, episode_count: 13 },
    ];
    const watchedSeasons = new Set<number>([1]);
    const partialProgress = { "2": 4 };

    expect(
      computeEffectiveSeasonWatched({
        seasonNumber: 1,
        seasonEpisodeCount: 7,
        watchedSeasonNumbers: watchedSeasons,
        seasonProgress: partialProgress,
      }),
    ).toBe(7);

    const partialSummary = computeTvTotalProgress({
      seasons,
      watchedSeasonNumbers: watchedSeasons,
      seasonProgress: partialProgress,
    });
    expect(partialSummary).toEqual({
      totalEpisodes: 20,
      watchedEpisodes: 11,
      allSeasonsComplete: false,
    });

    const fullSummary = computeTvTotalProgress({
      seasons,
      watchedSeasonNumbers: new Set([1, 2]),
      seasonProgress: {},
    });
    expect(fullSummary).toEqual({
      totalEpisodes: 20,
      watchedEpisodes: 20,
      allSeasonsComplete: true,
    });
  });
});

describe("AniList episode guide builders", () => {
  it("parses episode numbers and clean subtitles from Crunchyroll/AniList titles", () => {
    expect(parseStreamingEpisodeTitle("Episode 1 - The Journey's End", 1)).toEqual({
      episodeNumber: 1,
      title: "The Journey's End",
    });
    expect(parseStreamingEpisodeTitle("Ep. 12: Beyond", 12)).toEqual({
      episodeNumber: 12,
      title: "Beyond",
    });
    expect(parseStreamingEpisodeTitle("Special Preview", 5)).toEqual({
      episodeNumber: 5,
      title: "Special Preview",
    });
  });

  it("merges streamingEpisodes thumbnails with total episode counts and upgrades HTTP thumbnails", () => {
    const items = buildAnimeEpisodeItems({
      totalEpisodes: 4,
      streamingEpisodes: [
        {
          title: "Episode 1 - Start",
          thumbnail: "http://img1.ak.crunchyroll.com/1.jpg",
          url: "http://www.crunchyroll.com/watch/1",
          site: "Crunchyroll",
        },
        {
          title: "Episode 2 - Next",
          thumbnail: "https://img1.ak.crunchyroll.com/2.jpg",
          url: "https://www.crunchyroll.com/watch/2",
          site: "Crunchyroll",
        },
      ],
    });

    expect(items).toHaveLength(4);
    expect(items[0]).toMatchObject({
      episodeNumber: 1,
      title: "Start",
      thumbnailUrl: "https://img1.ak.crunchyroll.com/1.jpg",
      watchUrl: "https://www.crunchyroll.com/watch/1",
      site: "Crunchyroll",
    });
    expect(items[3]).toMatchObject({
      episodeNumber: 4,
      title: "",
      thumbnailUrl: null,
    });
  });
});
