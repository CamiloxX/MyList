import { describe, expect, it } from "vitest";
import {
  type AnilistMedia,
  CANONICAL_ANIME_GENRES,
  cleanAnilistDescription,
  dedupeByMalId,
  genreIdToName,
  genreNameToId,
  mapAnilistFormat,
  mapAnilistStatus,
  mapAnilistToJikanAnime,
} from "@/lib/anilist/transform";
import {
  jikanDurationMinutes,
  jikanFormatLabel,
  jikanOriginalTitle,
  jikanPoster,
  jikanTitle,
} from "@/lib/jikan/search";

const frierenMedia: AnilistMedia = {
  id: 154587,
  idMal: 52991,
  isAdult: false,
  title: {
    romaji: "Sousou no Frieren",
    english: "Frieren: Beyond Journey’s End",
    native: "葬送のフリーレン",
  },
  format: "TV",
  status: "FINISHED",
  episodes: 28,
  duration: 24,
  season: "FALL",
  seasonYear: 2023,
  startDate: { year: 2023 },
  averageScore: 90,
  popularity: 505309,
  description:
    "Elf mage Frieren &amp; friends.<br><br><i>Note:</i> It&#039;s a &ldquo;journey&rdquo; &#x2014; not over.<br>",
  genres: ["Adventure", "Drama", "Fantasy", "Hentai"],
  studios: {
    nodes: [{ id: 11, name: "MADHOUSE" }],
  },
  coverImage: {
    extraLarge: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg",
    large: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx154587.jpg",
    medium: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/small/bx154587.jpg",
  },
};

describe("anilist.cleanAnilistDescription", () => {
  it("returns null for empty or nullish descriptions", () => {
    expect(cleanAnilistDescription(null)).toBeNull();
    expect(cleanAnilistDescription(undefined)).toBeNull();
    expect(cleanAnilistDescription("   <br>  ")).toBeNull();
  });

  it("strips HTML tags, normalizes <br>, and decodes named and numeric entities", () => {
    expect(cleanAnilistDescription(frierenMedia.description)).toBe(
      "Elf mage Frieren & friends.\n\nNote: It's a \u201Cjourney\u201D \u2014 not over.",
    );
  });
});

describe("anilist.mapAnilistToJikanAnime", () => {
  it("maps idMal, titles, cover image, 0-10 score, duration, genres, and studios", () => {
    const mapped = mapAnilistToJikanAnime(frierenMedia);

    expect(mapped.mal_id).toBe(52991);
    expect(jikanTitle(mapped)).toBe("Frieren: Beyond Journey’s End");
    expect(jikanOriginalTitle(mapped)).toBe("Sousou no Frieren");
    expect(jikanPoster(mapped)).toBe(
      "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg",
    );
    expect(mapped.score).toBe(9);
    expect(mapped.year).toBe(2023);
    expect(mapped.season).toBe("fall");
    expect(mapped.episodes).toBe(28);
    expect(jikanDurationMinutes(mapped)).toBe(24);
    expect(jikanFormatLabel(mapped)).toBe("TV");
    expect(mapped.status).toBe("Finished Airing");
    expect(mapped.genres).toEqual([
      { mal_id: 2, type: "anime", name: "Adventure" },
      { mal_id: 8, type: "anime", name: "Drama" },
      { mal_id: 10, type: "anime", name: "Fantasy" },
    ]);
    expect(mapped.studios).toEqual([{ mal_id: 11, name: "MADHOUSE" }]);
  });

  it("falls back to AniList id when idMal is null and derives year from startDate", () => {
    const anilistOnly: AnilistMedia = {
      id: 189513,
      idMal: null,
      title: { romaji: "Sousou no Frieren: Mini", english: null, native: null },
      format: "TV_SHORT",
      status: "RELEASING",
      episodes: 12,
      duration: 2,
      seasonYear: null,
      startDate: { year: 2025 },
      averageScore: 73,
    };

    const mapped = mapAnilistToJikanAnime(anilistOnly);
    expect(mapped.mal_id).toBe(189513);
    expect(mapped.year).toBe(2025);
    expect(mapped.score).toBe(7.3);
    expect(jikanFormatLabel(mapped)).toBe("TV Corto");
    expect(mapped.status).toBe("Currently Airing");
  });
});

describe("anilist.formatAndStatusMappings", () => {
  it("maps AniList format and status enums cleanly", () => {
    expect(mapAnilistFormat("MOVIE")).toBe("Movie");
    expect(mapAnilistFormat("ONA")).toBe("ONA");
    expect(mapAnilistFormat("UNKNOWN")).toBeNull();

    expect(mapAnilistStatus("NOT_YET_RELEASED")).toBe("Not yet aired");
    expect(mapAnilistStatus("FINISHED")).toBe("Finished Airing");
    expect(mapAnilistStatus(undefined)).toBeNull();
  });
});

describe("anilist.genreMappingAndDedupe", () => {
  it("round-trips canonical genres and handles unknown genres deterministically", () => {
    for (const [name, id] of Object.entries(CANONICAL_ANIME_GENRES)) {
      expect(genreNameToId(name.toLowerCase())).toBe(id);
      expect(genreIdToName(id)).toBe(name);
    }

    const customId = genreNameToId("Isekai");
    expect(customId).toBeGreaterThanOrEqual(1000);
    expect(genreNameToId("isekai")).toBe(customId);
    expect(genreIdToName(customId, [{ mal_id: customId, name: "Isekai" }])).toBe("Isekai");
  });

  it("deduplicates anime entries by mal_id while preserving order", () => {
    const first = mapAnilistToJikanAnime(frierenMedia);
    const duplicate = mapAnilistToJikanAnime({ ...frierenMedia, id: 999999 });
    const other = mapAnilistToJikanAnime({ ...frierenMedia, id: 20, idMal: 20 });

    const deduped = dedupeByMalId([first, duplicate, other]);
    expect(deduped).toHaveLength(2);
    expect(deduped.map((item) => item.mal_id)).toEqual([52991, 20]);
  });
});
