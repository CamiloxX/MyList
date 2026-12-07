import { describe, expect, it } from "vitest";
import {
  attachLibraryMatchesToWorks,
  cleanAnilistBio,
  normalizeAnilistTitleCredits,
  normalizeTmdbMovieCredits,
  normalizeTmdbTvCredits,
  selectTopWorksPreservingLibrary,
} from "@/features/credits/transform";
import type { FilmographyWork } from "@/features/credits/types";

describe("normalizeTmdbMovieCredits", () => {
  it("extracts directors, production companies, and sorted main cast", () => {
    const res = normalizeTmdbMovieCredits({
      id: 693134,
      production_companies: [
        { id: 923, name: "Legendary Pictures" },
        { id: 923, name: "Legendary Pictures" },
        { id: 174, name: "Warner Bros. Pictures" },
      ],
      credits: {
        crew: [
          { id: 137427, name: "Denis Villeneuve", job: "Director" },
          { id: 999, name: "Someone Else", job: "Producer" },
        ],
        cast: [
          { id: 2, name: "Zendaya", character: "Chani", profile_path: "/z.jpg", order: 1 },
          {
            id: 1,
            name: "Timothée Chalamet",
            character: "Paul Atreides",
            profile_path: "/t.jpg",
            order: 0,
          },
        ],
      },
    });

    expect(res.creators).toEqual([
      {
        id: "137427",
        name: "Denis Villeneuve",
        roleLabel: "Director",
        entityKind: "person",
        href: "/credits/tmdb/person/137427",
      },
    ]);
    expect(res.studios.map((s) => s.name)).toEqual(["Legendary Pictures", "Warner Bros. Pictures"]);
    expect(res.cast.map((c) => c.name)).toEqual(["Timothée Chalamet", "Zendaya"]);
    expect(res.cast[0]?.imageUrl).toBe("https://image.tmdb.org/t/p/w185/t.jpg");
  });
});

describe("normalizeTmdbTvCredits", () => {
  it("prefers aggregate_credits, deduplicates network/company names, and extracts creators", () => {
    const res = normalizeTmdbTvCredits({
      id: 1396,
      created_by: [{ id: 66633, name: "Vince Gilligan" }],
      networks: [{ id: 174, name: "AMC" }],
      production_companies: [
        { id: 11073, name: "Sony Pictures Television" },
        { id: 174, name: "AMC" },
      ],
      aggregate_credits: {
        cast: [
          {
            id: 17419,
            name: "Bryan Cranston",
            profile_path: "/bc.jpg",
            order: 0,
            roles: [{ character: "Walter White" }],
          },
        ],
      },
      credits: { cast: [], crew: [] },
    });

    expect(res.creators[0]?.href).toBe("/credits/tmdb/person/66633");
    expect(res.studios).toEqual([
      { id: "174", name: "AMC", entityKind: "network", href: "/credits/tmdb/network/174" },
      {
        id: "11073",
        name: "Sony Pictures Television",
        entityKind: "company",
        href: "/credits/tmdb/company/11073",
      },
    ]);
    expect(res.cast[0]?.character).toBe("Walter White");
  });
});

describe("normalizeAnilistTitleCredits", () => {
  it("ranks directors before secondary roles and pairs characters with Japanese voice actors", () => {
    const res = normalizeAnilistTitleCredits({
      id: 154587,
      studios: { nodes: [{ id: 11, name: "MADHOUSE" }] },
      staff: {
        edges: [
          {
            role: "Series Composition",
            node: { id: 100, name: { full: "Tomohiro Suzuki" }, image: null },
          },
          {
            role: "Director",
            node: { id: 134254, name: { full: "Keiichirou Saitou" }, image: null },
          },
        ],
      },
      characters: {
        edges: [
          {
            role: "MAIN",
            node: {
              id: 176754,
              name: { full: "Frieren" },
              image: { medium: "https://s4.anilist.co/f.jpg" },
            },
            voiceActors: [
              {
                id: 107211,
                name: { full: "Atsumi Tanezaki" },
                image: { medium: "https://s4.anilist.co/at.jpg" },
              },
            ],
          },
        ],
      },
    });

    expect(res.creators.map((c) => c.name)).toEqual(["Keiichirou Saitou", "Tomohiro Suzuki"]);
    expect(res.studios[0]?.href).toBe("/credits/anilist/studio/11");
    expect(res.cast[0]).toMatchObject({
      name: "Atsumi Tanezaki",
      character: "Frieren",
      href: "/credits/anilist/person/107211",
    });
  });
});

describe("attachLibraryMatchesToWorks", () => {
  it("matches library entries (including AniList alt IDs) and counts watched works", () => {
    const works: FilmographyWork[] = [
      {
        key: "tmdb:tv:1396",
        source: "tmdb",
        kind: "tv",
        sourceId: "1396",
        title: "Breaking Bad",
        year: 2008,
        posterUrl: null,
        role: "Walter White",
        score: "8.9",
        popularityWeight: 1000,
        libraryItem: null,
        href: "/library/title/tmdb/tv/1396",
      },
      {
        key: "anilist:anime:52991",
        source: "anilist",
        kind: "anime",
        sourceId: "52991",
        altAnilistId: "154587",
        title: "Frieren",
        year: 2023,
        posterUrl: null,
        role: "Frieren",
        score: "9.1",
        popularityWeight: 900,
        libraryItem: null,
        href: "/library/title/anilist/anime/52991",
      },
      {
        key: "tmdb:movie:999",
        source: "tmdb",
        kind: "movie",
        sourceId: "999",
        title: "Unwatched Film",
        year: 2020,
        posterUrl: null,
        role: null,
        score: null,
        popularityWeight: 100,
        libraryItem: null,
        href: "/library/title/tmdb/movie/999",
      },
    ];

    const out = attachLibraryMatchesToWorks(works, [
      { id: "uuid-bb", source: "tmdb", source_id: "1396", kind: "tv", status: "watched" },
      { id: "uuid-fr", source: "anilist", source_id: "154587", kind: "anime", status: "watching" },
    ]);

    expect(out.watchedCount).toBe(1);
    expect(out.inLibraryCount).toBe(2);
    expect(out.works[0]?.href).toBe("/library/uuid-bb");
    expect(out.works[1]?.href).toBe("/library/uuid-fr");
    expect(out.works[2]?.href).toBe("/library/title/tmdb/movie/999");
  });
});

describe("cleanAnilistBio", () => {
  it("strips HTML and markdown links cleanly", () => {
    expect(cleanAnilistBio("[Twitter](https://x.com/test)<br>__Actor__ de voz")).toBe(
      "Twitter\nActor de voz",
    );
  });
});

describe("selectTopWorksPreservingLibrary", () => {
  it("preserves user-saved works ranked below the top-48 popularity slice", () => {
    const allWorks: FilmographyWork[] = Array.from({ length: 55 }, (_, i) => {
      const rank = i + 1;
      return {
        key: `tmdb:movie:${rank}`,
        source: "tmdb",
        kind: "movie",
        sourceId: String(rank),
        title: `Work ${rank}`,
        year: 2020,
        posterUrl: null,
        role: null,
        score: "7.5",
        popularityWeight: (56 - rank) * 10,
        libraryItem: null,
        href: `/library/title/tmdb/movie/${rank}`,
      };
    });

    const result = selectTopWorksPreservingLibrary(
      allWorks,
      [
        { id: "uuid-53", source: "tmdb", source_id: "53", kind: "movie", status: "watched" },
        { id: "uuid-2", source: "tmdb", source_id: "2", kind: "movie", status: "watching" },
      ],
      48,
    );

    expect(result.works).toHaveLength(48);
    expect(result.works[0]?.key).toBe("tmdb:movie:1");
    expect(result.works.some((w) => w.sourceId === "53" && w.href === "/library/uuid-53")).toBe(
      true,
    );
    expect(result.watchedCount).toBe(1);
    expect(result.inLibraryCount).toBe(2);
  });
});
