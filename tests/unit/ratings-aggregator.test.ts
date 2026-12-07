import { afterEach, describe, expect, it, vi } from "vitest";
import { getAggregatedRatings } from "@/lib/ratings/aggregator";
import {
  hasAnyExternalRating,
  parseMetacriticHtml,
  parseRottenTomatoesHtml,
  parseWikidataBindings,
  parseWikidataEntities,
} from "@/lib/ratings/parsers";

describe("parseWikidataBindings", () => {
  it("extracts IMDb, Rotten Tomatoes, Metacritic IDs and P444 scores", () => {
    const parsed = parseWikidataBindings([
      {
        imdb: { value: "tt15239678" },
        rt: { value: "/m/dune_part_two/" },
        mc: { value: "movie/dune-part-two" },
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
    ]);

    expect(parsed).toEqual({
      imdbId: "tt15239678",
      rtId: "m/dune_part_two",
      mcId: "movie/dune-part-two",
      scores: {
        imdb: "8.4",
        rottenTomatoes: "92",
        metacritic: "79",
      },
    });
  });

  it("ignores malformed or unsupported external identifiers", () => {
    const parsed = parseWikidataBindings([
      {
        imdb: { value: "invalid" },
        rt: { value: "not-a-valid-rt-prefix" },
        mc: { value: "person/nobody" },
      },
    ]);

    expect(parsed.imdbId).toBeNull();
    expect(parsed.rtId).toBeNull();
    expect(parsed.mcId).toBeNull();
  });
});

describe("parseWikidataEntities", () => {
  it("skips deprecated statements, prefers preferred/normal ranks, and extracts P444 scores", () => {
    const parsed = parseWikidataEntities(
      {
        entities: {
          Q1079: {
            claims: {
              P345: [{ rank: "normal", mainsnak: { datavalue: { value: "tt0903747" } } }],
              P1258: [
                { rank: "deprecated", mainsnak: { datavalue: { value: "tv/breaking-bad" } } },
                { rank: "normal", mainsnak: { datavalue: { value: "tv/breaking_bad" } } },
              ],
              P1712: [{ rank: "normal", mainsnak: { datavalue: { value: "/tv/breaking-bad/" } } }],
              P444: [
                {
                  rank: "normal",
                  mainsnak: { datavalue: { value: "96%" } },
                  qualifiers: {
                    P447: [{ datavalue: { value: { id: "Q105584" } } }],
                  },
                },
              ],
            },
          },
        },
      },
      ["Q1079"],
    );

    expect(parsed).toEqual({
      imdbId: "tt0903747",
      rtId: "tv/breaking_bad",
      mcId: "tv/breaking-bad",
      scores: {
        imdb: null,
        rottenTomatoes: "96",
        metacritic: null,
      },
      parentQids: [],
    });
  });

  it("extracts parent series QIDs from P179 and P361 statements", () => {
    const parsed = parseWikidataEntities({
      entities: {
        Q130377145: {
          claims: {
            P179: [{ rank: "normal", mainsnak: { datavalue: { value: { id: "Q115792176" } } } }],
            P361: [{ rank: "deprecated", mainsnak: { datavalue: { value: { id: "Q99999" } } } }],
          },
        },
      },
    });

    expect(parsed.parentQids).toEqual(["Q115792176"]);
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

describe("hasAnyExternalRating", () => {
  it("returns false when all ratings are null and true if any source is populated", () => {
    expect(hasAnyExternalRating(null)).toBe(false);
    expect(
      hasAnyExternalRating({
        imdb: null,
        rottenTomatoes: null,
        metacritic: null,
      }),
    ).toBe(false);
    expect(
      hasAnyExternalRating({
        imdb: null,
        rottenTomatoes: null,
        rottenTomatoesAudience: "97",
        metacritic: null,
      }),
    ).toBe(true);
  });
});

describe("getAggregatedRatings", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resolves anime stored under MAL ID via P4086|P8729 without hitting SPARQL", async () => {
    const calledUrls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calledUrls.push(url);

      if (url.includes("action=query") && url.includes("list=search")) {
        return new Response(JSON.stringify({ query: { search: [{ title: "Q130377145" }] } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("action=wbgetentities")) {
        return new Response(
          JSON.stringify({
            entities: {
              Q130377145: {
                claims: {
                  P345: [{ rank: "normal", mainsnak: { datavalue: { value: "tt29247640" } } }],
                  P1258: [
                    {
                      rank: "normal",
                      mainsnak: { datavalue: { value: "tv/frieren_beyond_journeys_end" } },
                    },
                  ],
                  P1712: [
                    {
                      rank: "normal",
                      mainsnak: { datavalue: { value: "tv/frieren-beyond-journeys-end" } },
                    },
                  ],
                },
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("v3-cinemeta.strem.io")) {
        return new Response(JSON.stringify({ meta: { imdbRating: "8.9" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("rottentomatoes.com")) {
        return new Response(
          `<script id="scoreDetails" type="application/json">{"criticsScore":{"scorePercent":"100%"},"audienceScore":{"scorePercent":"97%"}}</script>`,
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      if (url.includes("metacritic.com")) {
        return new Response(
          `<script type="application/ld+json">{"@type":"TVSeries","aggregateRating":{"ratingValue":87}}</script>`,
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      return new Response(null, { status: 404 });
    });

    const ratings = await getAggregatedRatings("anilist", "anime", "52991");

    expect(ratings).toEqual({
      imdb: "8.9",
      imdbUrl: "https://www.imdb.com/title/tt29247640/",
      rottenTomatoes: "100",
      rottenTomatoesAudience: "97",
      rottenTomatoesUrl: "https://www.rottentomatoes.com/tv/frieren_beyond_journeys_end",
      metacritic: "87",
      metacriticUrl: "https://www.metacritic.com/tv/frieren-beyond-journeys-end/",
    });
    expect(
      calledUrls.some(
        (u) =>
          u.includes("www.wikidata.org/w/api.php") &&
          decodeURIComponent(u).includes("haswbstatement:P4086=52991|P8729=52991"),
      ),
    ).toBe(true);
    expect(calledUrls.some((u) => u.includes("query.wikidata.org/sparql"))).toBe(false);
  });

  it("skips SPARQL fallback immediately when MediaWiki search returns clean empty results", async () => {
    const calledUrls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      calledUrls.push(String(input));
      return new Response(JSON.stringify({ query: { search: [] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const ratings = await getAggregatedRatings("anilist", "anime", "99999999");

    expect(ratings).toBeNull();
    expect(calledUrls).toHaveLength(1);
    expect(calledUrls.some((u) => u.includes("query.wikidata.org/sparql"))).toBe(false);
  });
});
