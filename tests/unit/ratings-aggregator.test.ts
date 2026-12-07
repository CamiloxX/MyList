import { afterEach, describe, expect, it, vi } from "vitest";
import { getAggregatedRatings } from "@/lib/ratings/aggregator";
import {
  hasAnyExternalRating,
  parseAnilistDualQueryPayload,
  parseKitsuMappingPayload,
  parseMetacriticHtml,
  parseMyAnimeListHtml,
  parseRottenTomatoesHtml,
  parseWikidataBindings,
  parseWikidataEntities,
} from "@/lib/ratings/parsers";

describe("parseWikidataBindings", () => {
  it("extracts IMDb, Rotten Tomatoes, Metacritic, MAL, AniList IDs and P444 scores", () => {
    const parsed = parseWikidataBindings([
      {
        imdb: { value: "tt15239678" },
        rt: { value: "/m/dune_part_two/" },
        mc: { value: "movie/dune-part-two" },
        mal: { value: "52991" },
        al: { value: "154587" },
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
      malId: "52991",
      anilistId: "154587",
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
        mal: { value: "abc" },
        al: { value: "12a" },
      },
    ]);

    expect(parsed.imdbId).toBeNull();
    expect(parsed.rtId).toBeNull();
    expect(parsed.mcId).toBeNull();
    expect(parsed.malId).toBeNull();
    expect(parsed.anilistId).toBeNull();
  });
});

describe("parseWikidataEntities", () => {
  it("skips deprecated statements, prefers preferred/normal ranks, and extracts P444 scores and anime IDs", () => {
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
              P4086: [{ rank: "normal", mainsnak: { datavalue: { value: "32281" } } }],
              P8729: [{ rank: "normal", mainsnak: { datavalue: { value: "21519" } } }],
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
      malId: "32281",
      anilistId: "21519",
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

describe("parseMyAnimeListHtml", () => {
  it("extracts score from Schema.org ratingValue span and formats to 2 decimals", () => {
    const html = `<span itemprop="ratingValue" class="score-label score-9">9.24</span>`;
    expect(parseMyAnimeListHtml(html)).toBe("9.24");
  });

  it("falls back to .score-label and returns null when unrated", () => {
    expect(parseMyAnimeListHtml(`<div class="score-label score-8">8.5</div>`)).toBe("8.50");
    expect(
      parseMyAnimeListHtml(`<span itemprop="ratingValue" class="score-label">N/A</span>`),
    ).toBeNull();
  });
});

describe("parseAnilistDualQueryPayload", () => {
  it("normalizes dual query results and respects preferredAnilistId", () => {
    const payload = {
      data: {
        byMal: {
          media: [
            {
              id: 154587,
              idMal: 52991,
              averageScore: 90,
              meanScore: 90,
              siteUrl: "https://anilist.co/anime/154587",
            },
          ],
        },
        byAl: {
          media: [
            {
              id: 21519,
              idMal: 32281,
              averageScore: null,
              meanScore: 85,
              siteUrl: "https://anilist.co/anime/21519",
            },
          ],
        },
      },
    };

    expect(parseAnilistDualQueryPayload(payload)).toEqual({
      anilistId: "154587",
      malId: "52991",
      score: "90",
      url: "https://anilist.co/anime/154587",
    });

    expect(parseAnilistDualQueryPayload(payload, "21519")).toEqual({
      anilistId: "21519",
      malId: "32281",
      score: "85",
      url: "https://anilist.co/anime/21519",
    });
  });

  it("returns null when both branches are empty", () => {
    expect(
      parseAnilistDualQueryPayload({
        data: { byMal: { media: [] }, byAl: { media: [] } },
      }),
    ).toBeNull();
  });
});

describe("parseKitsuMappingPayload", () => {
  it("extracts rounded percentage and kitsu.app URL from JSON:API mappings", () => {
    expect(
      parseKitsuMappingPayload({
        included: [
          {
            id: "46474",
            type: "anime",
            attributes: {
              slug: "sousou-no-frieren",
              averageRating: "88.86",
            },
          },
        ],
      }),
    ).toEqual({
      score: "89",
      url: "https://kitsu.app/anime/sousou-no-frieren",
    });
  });

  it("returns null when averageRating is null or included array is empty", () => {
    expect(
      parseKitsuMappingPayload({
        included: [{ id: "1", type: "anime", attributes: { slug: "test", averageRating: null } }],
      }),
    ).toBeNull();
    expect(parseKitsuMappingPayload({ included: [] })).toBeNull();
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
    expect(
      hasAnyExternalRating({
        imdb: null,
        rottenTomatoes: null,
        metacritic: null,
        anilist: "90",
      }),
    ).toBe(true);
  });
});

describe("getAggregatedRatings", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("aggregates all 6 platforms for anime when Wikidata and anime APIs respond", async () => {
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
                  P4086: [{ rank: "normal", mainsnak: { datavalue: { value: "52991" } } }],
                  P8729: [{ rank: "normal", mainsnak: { datavalue: { value: "154587" } } }],
                },
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("graphql.anilist.co")) {
        return new Response(
          JSON.stringify({
            data: {
              byMal: {
                media: [
                  {
                    id: 154587,
                    idMal: 52991,
                    averageScore: 90,
                    meanScore: 90,
                    siteUrl: "https://anilist.co/anime/154587",
                  },
                ],
              },
              byAl: { media: [] },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("myanimelist.net/anime/52991")) {
        return new Response(
          `<span itemprop="ratingValue" class="score-label score-9">9.24</span>`,
          {
            status: 200,
            headers: { "Content-Type": "text/html" },
          },
        );
      }
      if (url.includes("kitsu.io/api/edge/mappings")) {
        return new Response(
          JSON.stringify({
            included: [
              {
                id: "46474",
                type: "anime",
                attributes: { slug: "sousou-no-frieren", averageRating: "88.86" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/vnd.api+json" } },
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
      myAnimeList: "9.24",
      myAnimeListUrl: "https://myanimelist.net/anime/52991",
      anilist: "90",
      anilistUrl: "https://anilist.co/anime/154587",
      kitsu: "89",
      kitsuUrl: "https://kitsu.app/anime/sousou-no-frieren",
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

  it("still resolves MyAnimeList, AniList, and Kitsu for seasonal anime absent from Wikidata", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("www.wikidata.org/w/api.php")) {
        return new Response(JSON.stringify({ query: { search: [] } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("graphql.anilist.co")) {
        return new Response(
          JSON.stringify({
            data: {
              byMal: {
                media: [
                  {
                    id: 171018,
                    idMal: 57334,
                    averageScore: 84,
                    meanScore: 84,
                    siteUrl: "https://anilist.co/anime/171018",
                  },
                ],
              },
              byAl: { media: [] },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("myanimelist.net/anime/57334")) {
        return new Response(
          `<span itemprop="ratingValue" class="score-label score-8">8.52</span>`,
          {
            status: 200,
            headers: { "Content-Type": "text/html" },
          },
        );
      }
      if (url.includes("kitsu.io/api/edge/mappings")) {
        return new Response(
          JSON.stringify({
            included: [
              {
                id: "48112",
                type: "anime",
                attributes: { slug: "dandadan", averageRating: "83.60" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/vnd.api+json" } },
        );
      }
      return new Response(null, { status: 404 });
    });

    const ratings = await getAggregatedRatings("anilist", "anime", "57334");

    expect(ratings).toEqual({
      imdb: null,
      imdbUrl: null,
      rottenTomatoes: null,
      rottenTomatoesAudience: null,
      rottenTomatoesUrl: null,
      metacritic: null,
      metacriticUrl: null,
      myAnimeList: "8.52",
      myAnimeListUrl: "https://myanimelist.net/anime/57334",
      anilist: "84",
      anilistUrl: "https://anilist.co/anime/171018",
      kitsu: "84",
      kitsuUrl: "https://kitsu.app/anime/dandadan",
    });
  });

  it("skips SPARQL, MAL, and Kitsu when MediaWiki search and AniList return empty results", async () => {
    const calledUrls: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes("graphql.anilist.co")) {
        return new Response(
          JSON.stringify({ data: { byMal: { media: [] }, byAl: { media: [] } } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ query: { search: [] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const ratings = await getAggregatedRatings("anilist", "anime", "99999999");

    expect(ratings).toBeNull();
    expect(calledUrls).toHaveLength(2);
    expect(calledUrls.some((u) => u.includes("query.wikidata.org/sparql"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("myanimelist.net"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("kitsu.io"))).toBe(false);
  });
});
