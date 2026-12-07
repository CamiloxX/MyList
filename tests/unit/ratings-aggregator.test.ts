import { describe, expect, it } from "vitest";
import {
  hasAnyExternalRating,
  parseFilmaffinityHtml,
  parseMetacriticHtml,
  parseRottenTomatoesHtml,
  parseWikidataBindings,
} from "@/lib/ratings/parsers";

describe("parseWikidataBindings", () => {
  it("extracts IMDb, Rotten Tomatoes, Metacritic, FilmAffinity IDs and P444 scores", () => {
    const parsed = parseWikidataBindings([
      {
        imdb: { value: "tt15239678" },
        rt: { value: "/m/dune_part_two/" },
        mc: { value: "movie/dune-part-two" },
        fa: { value: "180929" },
        score: { value: "8.4/10" },
        by: { value: "http://www.wikidata.org/entity/Q37312" },
      },
      {
        score: { value: "92%" },
        by: { value: "http://www.wikidata.org/entity/Q105584" },
      },
      {
        score: { value: "79/100" },
        by: { value: "http://www.wikidata.org/entity/Q150248" },
      },
      {
        score: { value: "8,2/10" },
        by: { value: "http://www.wikidata.org/entity/Q2638147" },
      },
    ]);

    expect(parsed).toEqual({
      imdbId: "tt15239678",
      rtId: "m/dune_part_two",
      mcId: "movie/dune-part-two",
      faId: "180929",
      scores: {
        imdb: "8.4",
        rottenTomatoes: "92",
        metacritic: "79",
        filmaffinity: "8.2",
      },
    });
  });

  it("ignores malformed or unsupported external identifiers", () => {
    const parsed = parseWikidataBindings([
      {
        imdb: { value: "invalid" },
        rt: { value: "not-a-valid-rt-prefix" },
        mc: { value: "person/nobody" },
        fa: { value: "abc" },
      },
    ]);

    expect(parsed.imdbId).toBeNull();
    expect(parsed.rtId).toBeNull();
    expect(parsed.mcId).toBeNull();
    expect(parsed.faId).toBeNull();
  });
});

describe("parseRottenTomatoesHtml", () => {
  it("extracts critics and audience scores from embedded JSON", () => {
    const html = `
      <script id="scoreDetails" type="application/json">
        {"criticsScore":{"scorePercent":"96%","sentiment":"POSITIVE"},"audienceScore":{"scorePercent":"97%","sentiment":"POSITIVE"}}
      </script>
    `;
    expect(parseRottenTomatoesHtml(html)).toEqual({
      critics: "96",
      audience: "97",
    });
  });

  it("falls back to Schema.org JSON-LD aggregateRating when embedded score JSON is absent", () => {
    const html = `
      <script type="application/ld+json">
        {"@context":"http://schema.org","@type":"TVSeries","aggregateRating":{"@type":"AggregateRating","name":"Tomatometer","ratingValue":"88","bestRating":"100"}}
      </script>
    `;
    expect(parseRottenTomatoesHtml(html)).toEqual({
      critics: "88",
      audience: null,
    });
  });
});

describe("parseMetacriticHtml", () => {
  it("extracts Metascore from JSON-LD AggregateRating", () => {
    const html = `
      <script type="application/ld+json">
        {"@context":"https://schema.org","@type":"TVSeries","aggregateRating":{"@type":"AggregateRating","name":"Metascore","ratingValue":87}}
      </script>
    `;
    expect(parseMetacriticHtml(html)).toBe("87");
  });
});

describe("parseFilmaffinityHtml", () => {
  it("extracts score from movie-rat-avg regardless of attribute order or decimal separator", () => {
    const dotHtml = `<div id="movie-rat-avg" itemprop="ratingValue" content="8.8">8,8</div>`;
    const commaReversedHtml = `<div content="7,6" id="movie-rat-avg">7,6</div>`;

    expect(parseFilmaffinityHtml(dotHtml)).toBe("8.8");
    expect(parseFilmaffinityHtml(commaReversedHtml)).toBe("7.6");
    expect(parseFilmaffinityHtml(`<div>No rating yet</div>`)).toBeNull();
  });
});

describe("hasAnyExternalRating", () => {
  it("returns false when all ratings are null and true if any source is populated", () => {
    expect(hasAnyExternalRating(null)).toBe(false);
    expect(
      hasAnyExternalRating({
        imdb: null,
        rottenTomatoes: null,
        metacritic: null,
        filmaffinity: null,
      }),
    ).toBe(false);
    expect(
      hasAnyExternalRating({
        imdb: null,
        rottenTomatoes: null,
        metacritic: null,
        filmaffinity: "8.2",
      }),
    ).toBe(true);
  });
});
