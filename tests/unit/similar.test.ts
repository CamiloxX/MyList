import { describe, expect, it } from "vitest";
import {
  attachLibraryMatchesToSimilar,
  normalizeAnimeSimilar,
  normalizeTmdbMovieSimilar,
  normalizeTmdbTvSimilar,
} from "@/features/similar/transform";

describe("similar title normalizers", () => {
  it("normalizes TMDB movie recommendations while excluding current movie and duplicates", () => {
    const out = normalizeTmdbMovieSimilar(
      [
        {
          media_type: "movie",
          id: 100,
          title: "Current Movie",
          release_date: "2020-01-01",
          vote_average: 8.0,
        },
        {
          media_type: "movie",
          id: 200,
          title: "Dune: Part Two",
          poster_path: "/dune2.jpg",
          release_date: "2024-02-27",
          vote_average: 8.34,
        },
        {
          media_type: "movie",
          id: 200,
          title: "Duplicate Dune",
        },
      ],
      "100",
    );

    expect(out).toEqual([
      {
        key: "tmdb:movie:200",
        source: "tmdb",
        kind: "movie",
        sourceId: "200",
        title: "Dune: Part Two",
        posterUrl: "https://image.tmdb.org/t/p/w342/dune2.jpg",
        year: 2024,
        score: "8.3",
        libraryItem: null,
        href: "/library/title/tmdb/movie/200",
      },
    ]);
  });

  it("normalizes TMDB TV and AniList anime recommendations", () => {
    const tvOut = normalizeTmdbTvSimilar(
      [
        {
          media_type: "tv",
          id: 60059,
          name: "Better Call Saul",
          poster_path: "/bcs.jpg",
          first_air_date: "2015-02-08",
          vote_average: 8.7,
        },
      ],
      "1396",
    );
    expect(tvOut[0]).toMatchObject({
      key: "tmdb:tv:60059",
      title: "Better Call Saul",
      year: 2015,
      score: "8.7",
      href: "/library/title/tmdb/tv/60059",
    });

    const animeOut = normalizeAnimeSimilar(
      [
        {
          mal_id: 33352,
          title: "Violet Evergarden",
          title_english: "Violet Evergarden",
          year: 2018,
          score: 8.5,
          genres: [],
          studios: [],
          images: { webp: { large_image_url: "https://s4.anilist.co/violet.png" } },
        },
      ],
      "52991",
    );
    expect(animeOut[0]).toMatchObject({
      key: "anilist:anime:33352",
      title: "Violet Evergarden",
      posterUrl: "https://s4.anilist.co/violet.png",
      year: 2018,
      score: "8.5",
    });
  });

  it("attaches Supabase library matches and deep links saved titles to /library/[id]", () => {
    const base = normalizeTmdbTvSimilar(
      [
        { media_type: "tv", id: 60059, name: "Better Call Saul" },
        { media_type: "tv", id: 1399, name: "Game of Thrones" },
      ],
      "1396",
    );

    const enriched = attachLibraryMatchesToSimilar(base, [
      { id: "uuid-bcs", source: "tmdb", source_id: "60059", kind: "tv", status: "watched" },
    ]);

    expect(enriched[0]?.libraryItem).toEqual({ id: "uuid-bcs", status: "watched" });
    expect(enriched[0]?.href).toBe("/library/uuid-bcs");
    expect(enriched[1]?.libraryItem).toBeNull();
    expect(enriched[1]?.href).toBe("/library/title/tmdb/tv/1399");
  });
});
