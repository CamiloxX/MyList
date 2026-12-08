import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as imgProxyGet } from "@/app/api/img/[enc]/route";
import { getAnilistBanner } from "@/lib/anilist/banner";
import { anilistQuery } from "@/lib/anilist/client";
import { buildAnimeEpisodeItems } from "@/lib/anilist/episodes";
import { fetchAnilistMediaBySourceId } from "@/lib/anilist/media";
import { getAnilistNextEpisode } from "@/lib/anilist/next-episode";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import { proxyImg } from "@/lib/img-proxy";
import { getJikanAiring } from "@/lib/jikan/airing";
import { traverseAnimeFranchise } from "@/lib/jikan/relations";
import { getJikanTrailer } from "@/lib/jikan/videos";
import { getAggregatedRatings } from "@/lib/ratings/aggregator";
import {
  parseMetacriticHtml,
  parseRottenTomatoesHtml,
  parseWikidataEntities,
} from "@/lib/ratings/parsers";
import { tmdbFetch } from "@/lib/tmdb/client";
import { getMovieCollectionId, getTmdbCollection } from "@/lib/tmdb/collection";
import { getExternalIds, getWatchProvidersForTitle } from "@/lib/tmdb/discover";
import { tmdbImage } from "@/lib/tmdb/images";
import { searchTmdb } from "@/lib/tmdb/search";
import { getTmdbTvSeasons } from "@/lib/tmdb/tv";
import { getTmdbTrailer } from "@/lib/tmdb/videos";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("TMDB client, search, trailers, and ID validation", () => {
  it("rejects paths containing query strings, fragments, backslashes, or missing leading slash", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    for (const badPath of [
      "movie/550",
      "/movie/550?api_key=evil",
      "/movie/550#fragment",
      "/movie\\550",
    ]) {
      await expect(tmdbFetch(badPath)).rejects.toThrow("Invalid TMDB request path");
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("retries once on transient 5xx/429 responses in tmdbFetch and throws on corrupt 200 JSON", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response("rate limited", { status: 429, headers: { "Retry-After": "0" } }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 42 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const data = await tmdbFetch<{ id: number }>("/movie/42");
    expect(data).toEqual({ id: 42 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("<html>oops", { status: 200 }),
    );
    await expect(tmdbFetch("/movie/42")).rejects.toThrow("TMDB returned invalid JSON payload");
  });

  it("fetches es-ES and en-US trailers in parallel and falls back when es-ES fails or has no trailer", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get("language") === "es-ES") {
        return new Response("upstream down", { status: 500 });
      }
      return new Response(
        JSON.stringify({
          results: [
            {
              id: "bad",
              key: "../../evil",
              name: "Invalid Key",
              site: "YouTube",
              type: "Trailer",
              official: true,
            },
            {
              id: "ok",
              key: "dQw4w9WgXcQ",
              name: "Official Trailer",
              site: "YouTube",
              type: "Trailer",
              official: true,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const trailer = await getTmdbTrailer("movie", "157336");
    expect(trailer).toEqual({ youtubeKey: "dQw4w9WgXcQ", name: "Official Trailer" });
    expect(fetchSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("returns surviving TMDB search results via Promise.allSettled when one locale errors", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get("language") === "en-US") {
        return new Response("gateway timeout", { status: 504 });
      }
      return new Response(
        JSON.stringify({
          page: 1,
          total_pages: 1,
          total_results: 1,
          results: [{ media_type: "movie", id: 101, title: "Pelicula" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const results = await searchTmdb("  Pelicula  ", -5);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ id: 101, title: "Pelicula" });
  });

  it("rejects malformed TMDB IDs without calling fetch and normalizes region codes", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          results: {
            CO: {
              link: "https://www.themoviedb.org/movie/10/watch",
              flatrate: [{ provider_id: 8, provider_name: "Netflix", display_priority: 1 }],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    expect(await getWatchProvidersForTitle(Number.NaN, "movie", "co")).toBeNull();
    expect(await getWatchProvidersForTitle(10, "movie", "bad-region")).toBeNull();
    expect(await getExternalIds(Number.NaN, "tv")).toEqual({ imdbId: null, wikidataId: null });
    expect(await getTmdbTvSeasons("123abc")).toBeNull();
    expect(await getMovieCollectionId("10/credits")).toBeNull();
    expect(await getTmdbCollection(0)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    const providers = await getWatchProvidersForTitle(10, "movie", " co ");
    expect(providers?.flatrate[0]?.provider_name).toBe("Netflix");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("normalizes TMDB image paths and rejects full URLs", () => {
    expect(tmdbImage("  abc.jpg  ")).toBe("https://image.tmdb.org/t/p/w342/abc.jpg");
    expect(tmdbImage("   ")).toBeNull();
    expect(tmdbImage("https://evil.com/a.jpg")).toBeNull();
  });
});

describe("AniList client, episode guide, and franchise traversal", () => {
  it("handles null JSON payload in anilistQuery without TypeError", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("null", { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    await expect(anilistQuery("{ Viewer { id } }")).rejects.toThrow("AniList returned empty data");
  });

  it("rejects non-numeric suffixes in AniList and Jikan ID helpers without calling fetch", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(await fetchAnilistMediaBySourceId("52991abc")).toBeNull();
    expect(await getAnilistBanner("52991/evil")).toBeNull();
    expect(await getAnilistNextEpisode("0")).toBeNull();
    expect(await getJikanAiring("12x")).toBeNull();
    expect(await traverseAnimeFranchise(-1)).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("drops unsafe javascript:/data: URLs in buildAnimeEpisodeItems while upgrading http://", () => {
    const items = buildAnimeEpisodeItems({
      totalEpisodes: -3,
      streamingEpisodes: [
        {
          title: "Episode 1 - Safe",
          thumbnail: "http://img1.ak.crunchyroll.com/1.jpg",
          url: "javascript:alert(1)",
          site: "Crunchyroll",
        },
        {
          title: "Episode 2 - DataThumb",
          thumbnail: "data:image/svg+xml,<svg/>",
          url: "http://www.crunchyroll.com/watch/2",
          site: "Crunchyroll",
        },
      ],
    });

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      episodeNumber: 1,
      thumbnailUrl: "https://img1.ak.crunchyroll.com/1.jpg",
      watchUrl: null,
    });
    expect(items[1]).toMatchObject({
      episodeNumber: 2,
      thumbnailUrl: null,
      watchUrl: "https://www.crunchyroll.com/watch/2",
    });
  });

  it("stops BFS expansion once MAX_NODES are discovered and preserves parent links", async () => {
    const calledIds: number[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as { variables?: { id?: number } };
      const id = parsedBody.variables?.id ?? 0;
      calledIds.push(id);

      // Origin 1 fans out to 15 sequels directly, immediately hitting MAX_NODES (14).
      const edges =
        id === 1
          ? Array.from({ length: 15 }, (_, idx) => ({
              relationType: "SEQUEL",
              node: {
                id: 100 + idx,
                idMal: 100 + idx,
                type: "ANIME",
                isAdult: false,
                title: { english: `Seq ${idx}`, romaji: null },
              },
            }))
          : [];

      return new Response(
        JSON.stringify({
          data: {
            byMal: { media: [{ relations: { edges } }] },
            byAl: { media: [] },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const nodes = await traverseAnimeFranchise(1);
    expect(nodes).toHaveLength(14);
    expect(nodes[0]).toEqual({ malId: 1, relationToParent: null, parentMalId: null });
    expect(nodes[1]).toEqual({ malId: 100, relationToParent: "Sequel", parentMalId: 1 });
    // Should not waste 13 extra relation fetches once 14 nodes are already discovered.
    expect(calledIds).toEqual([1]);
  });

  it("validates and trims YouTube trailer keys in getJikanTrailer", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              byMal: {
                media: [
                  {
                    id: 154587,
                    idMal: 52991,
                    title: { romaji: "Frieren", english: "Frieren" },
                    trailer: { id: "bad/key?foo=1", site: "youtube" },
                  },
                ],
              },
              byAl: { media: [] },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              byMal: {
                media: [
                  {
                    id: 154587,
                    idMal: 52991,
                    title: { romaji: "Frieren", english: "Frieren" },
                    trailer: { id: "  ZEkwCGJ3o7M  ", site: "youtube" },
                  },
                ],
              },
              byAl: { media: [] },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    expect(await getJikanTrailer("52991")).toBeNull();
    expect(await getJikanTrailer("52991")).toEqual({
      youtubeKey: "ZEkwCGJ3o7M",
      name: "Frieren",
    });
  });
});

describe("OMDb timeout guard and ratings aggregator/parsers", () => {
  it("sends AbortSignal timeout and rejects invalid IMDb IDs in getOmdbRatings", async () => {
    vi.resetModules();
    vi.stubEnv("OMDB_API_KEY", "test-omdb-key");
    const { getOmdbRatings } = await import("@/lib/omdb/client");

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          Response: "True",
          imdbRating: "8.7",
          Metascore: "85",
          Ratings: [{ Source: "Rotten Tomatoes", Value: "94%" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    expect(await getOmdbRatings("not-imdb")).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    const ratings = await getOmdbRatings(" tt15239678 ");
    expect(ratings).toEqual({ imdb: "8.7", rottenTomatoes: "94", metacritic: "85" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("falls back to MAL/Kitsu when AniList returns HTTP 200 with data:null errors, and parallelizes Cinemeta movie fallback", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("www.wikidata.org/w/api.php") && url.includes("list=search")) {
        return new Response(JSON.stringify({ query: { search: [{ title: "Q999" }] } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("action=wbgetentities")) {
        return new Response(
          JSON.stringify({
            entities: {
              Q999: {
                claims: {
                  P345: [{ rank: "normal", mainsnak: { datavalue: { value: "tt5311514" } } }],
                },
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("graphql.anilist.co")) {
        return new Response(
          JSON.stringify({ data: null, errors: [{ message: "Internal Server Error" }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("v3-cinemeta.strem.io/meta/series/")) {
        return new Response(null, { status: 404 });
      }
      if (url.includes("v3-cinemeta.strem.io/meta/movie/")) {
        return new Response(JSON.stringify({ meta: { imdbRating: "8.4" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("myanimelist.net/anime/32281")) {
        return new Response(`<span itemprop="ratingValue">8.83</span>`, { status: 200 });
      }
      if (url.includes("kitsu.io/api/edge/mappings")) {
        return new Response(
          JSON.stringify({
            included: [
              {
                id: "11614",
                type: "anime",
                attributes: { slug: "kimi-no-na-wa", averageRating: "84.9" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/vnd.api+json" } },
        );
      }
      return new Response(null, { status: 404 });
    });

    const ratings = await getAggregatedRatings("anilist", "anime", "32281");
    expect(ratings).toMatchObject({
      imdb: "8.4",
      myAnimeList: "8.83",
      kitsu: "85",
    });

    expect(await getAggregatedRatings("tmdb", "anime", "123")).toBeNull();
    expect(await getAggregatedRatings("tmdb", "movie", "123abc")).toBeNull();
  });

  it("scales Schema.org bestRating=10 blocks and survives malformed Wikidata claim arrays", () => {
    const html10 = `<script type="application/ld+json">{"aggregateRating":{"ratingValue":8.6,"bestRating":10}}</script>`;
    expect(parseRottenTomatoesHtml(html10)).toEqual({ critics: "86", audience: null });
    expect(parseMetacriticHtml(html10)).toBe("86");

    const parsed = parseWikidataEntities({
      entities: {
        Q1: {
          claims: {
            P345: "not-an-array",
            P444: [
              {
                rank: "normal",
                mainsnak: { datavalue: { value: "8.5" } },
                qualifiers: { P447: "not-an-array" },
              },
            ],
          },
        },
      },
    });
    expect(parsed.imdbId).toBeNull();
    expect(parsed.scores.imdb).toBeNull();
  });
});

describe("Image proxy SSRF/MIME/size guards, image domains, and cron error handling", () => {
  it("validates URLs in proxyImg and image-domains helpers", () => {
    expect(proxyImg("https://image.tmdb.org/t/p/w92/logo.png")).toMatch(/^\/api\/img\//);
    expect(proxyImg("https://s4.anilist.co/file/anilistcdn/link/icon/5.png")).toMatch(
      /^\/api\/img\//,
    );
    expect(proxyImg("https://image.tmdb.org/evil/path.png")).toBeNull();
    expect(proxyImg("https://image.tmdb.org:8443/t/p/w92/logo.png")).toBeNull();
    expect(proxyImg("https://user:pass@s4.anilist.co/a.png")).toBeNull();
    expect(proxyImg("http://s4.anilist.co/a.png")).toBeNull();
    expect(proxyImg("https://example.com/a.png")).toBeNull();

    expect(normalizePosterSrc("https://user:pass@image.tmdb.org/t/p/w342/a.jpg")).toBeNull();
    expect(isNextImageOptimizable("https://image.tmdb.org:8443/t/p/w342/a.jpg")).toBe(false);
    expect(isNextImageOptimizable("https://user@image.tmdb.org/t/p/w342/a.jpg")).toBe(false);
  });

  it("blocks invalid encodings, redirect SSRF, unsafe MIME types, and oversized payloads in /api/img/[enc]", async () => {
    const badRes = await imgProxyGet(new Request("http://localhost/api/img/bad"), {
      params: Promise.resolve({ enc: "not!valid*base64" }),
    });
    expect(badRes.status).toBe(400);

    const evilTargetEnc = Buffer.from("https://image.tmdb.org/other/secret", "utf8").toString(
      "base64url",
    );
    const badPathRes = await imgProxyGet(new Request("http://localhost/api/img/x"), {
      params: Promise.resolve({ enc: evilTargetEnc }),
    });
    expect(badPathRes.status).toBe(400);

    const validEnc = Buffer.from("https://image.tmdb.org/t/p/w92/logo.png", "utf8").toString(
      "base64url",
    );

    // 1. Redirect response must not be followed (redirect: "manual" -> 502)
    const redirectSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { Location: "http://169.254.169.254/" } }),
      );
    const redirectRes = await imgProxyGet(new Request("http://localhost/api/img/x"), {
      params: Promise.resolve({ enc: validEnc }),
    });
    expect(redirectRes.status).toBe(502);
    expect(redirectSpy.mock.calls[0]?.[1]?.redirect).toBe("manual");

    // 2. SVG/HTML MIME response must be rejected with 502
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("<svg onload=alert(1)/>", {
        status: 200,
        headers: { "Content-Type": "image/svg+xml" },
      }),
    );
    const svgRes = await imgProxyGet(new Request("http://localhost/api/img/x"), {
      params: Promise.resolve({ enc: validEnc }),
    });
    expect(svgRes.status).toBe(502);

    // 3. Oversized Content-Length (>5MB) must be rejected with 502
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("tiny", {
        status: 200,
        headers: { "Content-Type": "image/png", "Content-Length": String(10 * 1024 * 1024) },
      }),
    );
    const oversizedRes = await imgProxyGet(new Request("http://localhost/api/img/x"), {
      params: Promise.resolve({ enc: validEnc }),
    });
    expect(oversizedRes.status).toBe(502);

    // 4. Valid PNG includes nosniff + sandbox CSP headers
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { "Content-Type": "image/png" },
      }),
    );
    const okRes = await imgProxyGet(new Request("http://localhost/api/img/x"), {
      params: Promise.resolve({ enc: validEnc }),
    });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(okRes.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
  });

  it("exports maxDuration=60 on cron routes and returns structured JSON 500 on unexpected failure", async () => {
    vi.resetModules();
    vi.stubEnv("CRON_SECRET", "super-secret-cron-token-value");
    vi.doMock("@/features/notifications/dispatch", () => ({
      dispatchDueNotifications: vi.fn().mockRejectedValue(new Error("db connection exploded")),
    }));

    const notificationsRoute = await import("@/app/api/cron/notifications/route");
    const weeklyRoute = await import("@/app/api/cron/weekly-summary/route");
    const episodesRoute = await import("@/app/api/cron/new-episodes/route");

    expect(notificationsRoute.maxDuration).toBe(60);
    expect(weeklyRoute.maxDuration).toBe(60);
    expect(episodesRoute.maxDuration).toBe(60);

    const res = await notificationsRoute.GET(
      new Request("http://localhost/api/cron/notifications", {
        headers: { Authorization: "Bearer super-secret-cron-token-value" },
      }),
    );

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: "Internal error" });
    vi.doUnmock("@/features/notifications/dispatch");
  });

  it("skips oversized HTML pages cleanly in getAggregatedRatings without throwing", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/external_ids")) {
        return new Response(JSON.stringify({ imdb_id: "tt1234567", wikidata_id: "Q12345" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("action=wbgetentities")) {
        return new Response(
          JSON.stringify({
            entities: {
              Q12345: {
                claims: {
                  P1258: [{ rank: "normal", mainsnak: { datavalue: { value: "m/huge_movie" } } }],
                },
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("rottentomatoes.com")) {
        return new Response("<html>big</html>", {
          status: 200,
          headers: { "Content-Type": "text/html", "Content-Length": String(5 * 1024 * 1024) },
        });
      }
      if (url.includes("v3-cinemeta.strem.io")) {
        return new Response(JSON.stringify({ meta: { imdbRating: "7.8" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });

    const ratings = await getAggregatedRatings("tmdb", "movie", "12345");
    expect(ratings).toMatchObject({
      imdb: "7.8",
      rottenTomatoes: null,
    });
  });
});
