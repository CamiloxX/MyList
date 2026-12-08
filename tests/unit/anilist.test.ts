import { describe, expect, it } from "vitest";
import { resolveStreamingBrandKey } from "@/features/discover/components/streaming-brand-icon";
import {
  parseAnilistStreamingLinks,
  resolveProviderTileColor,
  safeHexColor,
} from "@/lib/anilist/streaming-utils";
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

describe("anilist.streamingProviders", () => {
  it("normalizes valid hex colors and rejects invalid ones", () => {
    expect(safeHexColor("#f88b24")).toBe("#F88B24");
    expect(safeHexColor(" #abc ")).toBe("#AABBCC");
    expect(safeHexColor("orange")).toBeNull();
    expect(safeHexColor("#12345")).toBeNull();
    expect(safeHexColor(null)).toBeNull();
  });

  it("picks contrast-safe tile colors so white PNG icons never render white-on-white", () => {
    expect(resolveProviderTileColor("#F88B24")).toBe("#F88B24");
    expect(resolveProviderTileColor("#E50914")).toBe("#E50914");
    expect(resolveProviderTileColor("#03AEEF")).toBe("#03AEEF");
    expect(resolveProviderTileColor("#1CE783")).toBe("#1CE783");

    expect(resolveProviderTileColor(null)).toBe("#18181B");
    expect(resolveProviderTileColor("#FFFFFF")).toBe("#18181B");
    expect(resolveProviderTileColor("#FAFAFA")).toBe("#18181B");
    expect(resolveProviderTileColor("not-a-color")).toBe("#18181B");
  });

  it("filters Hotaru no Yomeiri (63293) links to STREAMING with color and deduplicates case-insensitively", () => {
    const parsed = parseAnilistStreamingLinks([
      {
        site: "Official Site",
        url: "https://hotaru-anime.com/",
        type: "INFO",
        icon: null,
        color: null,
      },
      {
        site: "Twitter",
        url: "https://x.com/hotaru_anime_pr",
        type: "SOCIAL",
        icon: "https://s4.anilist.co/file/anilistcdn/link/icon/219-EwrfceXsqIWg.png",
        color: "#000000",
      },
      {
        site: "Crunchyroll",
        url: "https://www.crunchyroll.com/series/GT00383999",
        type: "STREAMING",
        icon: "https://s4.anilist.co/file/anilistcdn/link/icon/5-AWN2pVlluCOO.png",
        color: "#F88B24",
      },
      {
        site: "crunchyroll",
        url: "https://www.crunchyroll.com/es/series/GT00383999",
        type: "STREAMING",
        icon: null,
        color: "#FF5E00",
      },
      {
        site: "Netflix",
        url: "https://www.netflix.com/title/123",
        type: "STREAMING",
        icon: null,
        color: null,
      },
      {
        site: "netflix",
        url: "https://www.netflix.com/es/title/123",
        type: "STREAMING",
        icon: "https://s4.anilist.co/file/anilistcdn/link/icon/10-rVGPom8RCiwH.png",
        color: "#e50914",
      },
    ]);

    expect(parsed).toEqual([
      {
        name: "Crunchyroll",
        url: "https://www.crunchyroll.com/series/GT00383999",
        iconUrl: "https://s4.anilist.co/file/anilistcdn/link/icon/5-AWN2pVlluCOO.png",
        color: "#F88B24",
      },
      {
        name: "Netflix",
        url: "https://www.netflix.com/title/123",
        iconUrl: "https://s4.anilist.co/file/anilistcdn/link/icon/10-rVGPom8RCiwH.png",
        color: "#E50914",
      },
    ]);
  });

  it("maps known streaming sites to canonical brand icon keys and leaves long-tail sites to fallback", () => {
    expect(resolveStreamingBrandKey("Crunchyroll")).toBe("crunchyroll");
    expect(resolveStreamingBrandKey("Netflix")).toBe("netflix");
    expect(resolveStreamingBrandKey("Amazon Prime Video")).toBe("prime_video");
    expect(resolveStreamingBrandKey("Prime Video")).toBe("prime_video");
    expect(resolveStreamingBrandKey("Disney Plus")).toBe("disney_plus");
    expect(resolveStreamingBrandKey("Disney+")).toBe("disney_plus");
    expect(resolveStreamingBrandKey("Star+")).toBe("star_plus");
    expect(resolveStreamingBrandKey("Hulu")).toBe("hulu");
    expect(resolveStreamingBrandKey("Bilibili TV")).toBe("bilibili");
    expect(resolveStreamingBrandKey("Bilibili")).toBe("bilibili");
    expect(resolveStreamingBrandKey("HIDIVE")).toBe("hidive");
    expect(resolveStreamingBrandKey("Max")).toBe("max");
    expect(resolveStreamingBrandKey("HBO Max")).toBe("hbo_max");
    expect(resolveStreamingBrandKey("YouTube")).toBe("youtube");
    expect(resolveStreamingBrandKey("Tubi TV")).toBe("tubi");
    expect(resolveStreamingBrandKey("iQ")).toBe("iqiyi");
    expect(resolveStreamingBrandKey("Apple TV+")).toBe("apple_tv");
    expect(resolveStreamingBrandKey("Niconico Video")).toBe("niconico");
    expect(resolveStreamingBrandKey("Twitch")).toBe("twitch");
    expect(resolveStreamingBrandKey("Paramount+")).toBe("paramount_plus");
    expect(resolveStreamingBrandKey("Adult Swim")).toBe("adult_swim");

    expect(resolveStreamingBrandKey("Hoopla")).toBeNull();
    expect(resolveStreamingBrandKey("OceanVeil")).toBeNull();
  });
});
