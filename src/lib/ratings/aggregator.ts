import "server-only";

import { cache } from "react";
import { serverEnv } from "@/lib/env/server";
import { getOmdbRatings } from "@/lib/omdb/client";
import type { OmdbRatings } from "@/lib/omdb/schemas";
import { getExternalIds } from "@/lib/tmdb/discover";
import {
  hasAnyExternalRating,
  IMDB_ID_RE,
  NUMERIC_ID_RE,
  type ParsedAnilistRating,
  type ParsedWikidataMetadata,
  parseAnilistDualQueryPayload,
  parseAnilistRatingNode,
  parseKitsuMappingPayload,
  parseMetacriticHtml,
  parseMyAnimeListHtml,
  parseRottenTomatoesHtml,
  parseTenScaleScore,
  parseWikidataBindings,
  parseWikidataEntities,
  WIKIDATA_QID_RE,
  type WikidataBinding,
} from "./parsers";

/** Revalidate external aggregator scores once per week. */
const RATINGS_REVALIDATE_SECONDS = 60 * 60 * 24 * 7;
const FETCH_TIMEOUT_MS = 3800;
const MAX_HTML_BYTES = 2 * 1024 * 1024;

const PUBLIC_WEB_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (compatible; MyListMetadata/1.0; +https://my-list-henna.vercel.app)",
  "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
};

const API_HEADERS: Record<string, string> = {
  "User-Agent": "MyList/1.0 (https://my-list-henna.vercel.app; github.com/CamiloxX/MyList)",
  Accept: "application/json",
};

const ANILIST_DUAL_RATING_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) { id idMal averageScore meanScore siteUrl }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) { id idMal averageScore meanScore siteUrl }
    }
  }
`;

const ANILIST_SINGLE_BY_ID_QUERY = `
  query ($id: Int) {
    Media(id: $id, type: ANIME) { id idMal averageScore meanScore siteUrl }
  }
`;

const ANILIST_SINGLE_BY_MAL_QUERY = `
  query ($idMal: Int) {
    Media(idMal: $idMal, type: ANIME) { id idMal averageScore meanScore siteUrl }
  }
`;

async function readTextCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    return text.length > maxBytes ? text.slice(0, maxBytes) : text;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const remaining = maxBytes - totalBytes;
      if (remaining <= 0) {
        await reader.cancel().catch(() => undefined);
        break;
      }
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        totalBytes += remaining;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

async function fetchTextSafe(url: string, headers: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: RATINGS_REVALIDATE_SECONDS },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    const contentLength = res.headers.get("content-length");
    if (contentLength) {
      const len = Number.parseInt(contentLength, 10);
      if (Number.isFinite(len) && len > MAX_HTML_BYTES) {
        await res.body?.cancel().catch(() => undefined);
        return null;
      }
    }
    return await readTextCapped(res, MAX_HTML_BYTES);
  } catch {
    return null;
  }
}

async function fetchJsonWithStatus(
  url: string,
  headers: Record<string, string>,
): Promise<{ ok: true; data: unknown } | { ok: false; data: null }> {
  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: RATINGS_REVALIDATE_SECONDS },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, data: null };
    }
    const data: unknown = await res.json();
    return { ok: true, data };
  } catch {
    return { ok: false, data: null };
  }
}

async function fetchJsonSafe(url: string, headers: Record<string, string>): Promise<unknown> {
  const res = await fetchJsonWithStatus(url, headers);
  return res.ok ? res.data : null;
}

async function searchWikidataQids(
  statementQuery: string,
): Promise<{ ok: boolean; qids: string[] }> {
  const url =
    `https://www.wikidata.org/w/api.php?action=query&list=search` +
    `&srsearch=${encodeURIComponent(statementQuery)}&srlimit=3&format=json`;
  const res = await fetchJsonWithStatus(url, API_HEADERS);
  if (!res.ok) return { ok: false, qids: [] };
  if (!res.data || typeof res.data !== "object") return { ok: true, qids: [] };
  const search = (res.data as { query?: { search?: unknown } }).query?.search;
  if (!Array.isArray(search)) return { ok: true, qids: [] };
  const qids: string[] = [];
  for (const row of search) {
    if (!row || typeof row !== "object") continue;
    const title = (row as { title?: unknown }).title;
    if (typeof title === "string" && WIKIDATA_QID_RE.test(title) && !qids.includes(title)) {
      qids.push(title);
    }
  }
  return { ok: true, qids };
}

async function fetchWikidataEntities(
  qids: ReadonlyArray<string>,
): Promise<
  { ok: true; data: ReturnType<typeof parseWikidataEntities> | null } | { ok: false; data: null }
> {
  if (qids.length === 0) return { ok: true, data: null };
  const url =
    `https://www.wikidata.org/w/api.php?action=wbgetentities` +
    `&ids=${encodeURIComponent(qids.join("|"))}&props=claims&format=json`;
  const res = await fetchJsonWithStatus(url, API_HEADERS);
  if (!res.ok) return { ok: false, data: null };
  if (!res.data || typeof res.data !== "object") return { ok: true, data: null };
  return { ok: true, data: parseWikidataEntities(res.data, qids) };
}

type MediaWikiOutcome =
  | { status: "hit"; metadata: ParsedWikidataMetadata }
  | { status: "empty" }
  | { status: "error" };

async function resolveViaMediaWikiApi(
  source: string,
  kind: string,
  safeNumericId: string | null,
  safeImdbId: string | null,
  preResolvedWikidataId: string | null,
): Promise<MediaWikiOutcome> {
  let qids: string[] =
    preResolvedWikidataId && WIKIDATA_QID_RE.test(preResolvedWikidataId)
      ? [preResolvedWikidataId]
      : [];
  let hadApiError = false;

  if (qids.length === 0 && safeNumericId) {
    let query: string | null = null;
    if (source === "anilist") {
      // Anime library items may use either MAL ID (P4086) or AniList ID (P8729).
      query = `haswbstatement:P4086=${safeNumericId}|P8729=${safeNumericId}`;
    } else if (source === "tmdb" && kind === "movie") {
      query = `haswbstatement:P4947=${safeNumericId}`;
    } else if (source === "tmdb" && kind === "tv") {
      query = `haswbstatement:P4983=${safeNumericId}`;
    }

    if (query) {
      const searchRes = await searchWikidataQids(query);
      if (!searchRes.ok) hadApiError = true;
      else qids = searchRes.qids;
    }
  }

  if (qids.length === 0 && safeImdbId) {
    const imdbSearch = await searchWikidataQids(`haswbstatement:P345=${safeImdbId}`);
    if (!imdbSearch.ok) hadApiError = true;
    else qids = imdbSearch.qids;
  }

  if (qids.length === 0) {
    return hadApiError ? { status: "error" } : { status: "empty" };
  }

  const primaryRes = await fetchWikidataEntities(qids.slice(0, 3));
  if (!primaryRes.ok) return { status: "error" };
  if (!primaryRes.data) return { status: "empty" };

  const primary = primaryRes.data;
  let merged: ParsedWikidataMetadata = {
    imdbId: primary.imdbId ?? safeImdbId,
    rtId: primary.rtId,
    mcId: primary.mcId,
    malId: primary.malId,
    anilistId: primary.anilistId,
    scores: { ...primary.scores },
  };

  const needsAnimeIds = source === "anilist" && (!merged.malId || !merged.anilistId);
  if ((!merged.rtId || !merged.mcId || needsAnimeIds) && primary.parentQids.length > 0) {
    const parentsRes = await fetchWikidataEntities(primary.parentQids.slice(0, 3));
    if (parentsRes.ok && parentsRes.data) {
      const parents = parentsRes.data;
      merged = {
        imdbId: merged.imdbId ?? parents.imdbId,
        rtId: merged.rtId ?? parents.rtId,
        mcId: merged.mcId ?? parents.mcId,
        malId: merged.malId ?? parents.malId,
        anilistId: merged.anilistId ?? parents.anilistId,
        scores: {
          imdb: merged.scores.imdb ?? parents.scores.imdb,
          rottenTomatoes: merged.scores.rottenTomatoes ?? parents.scores.rottenTomatoes,
          metacritic: merged.scores.metacritic ?? parents.scores.metacritic,
        },
      };
    }
  }

  return merged.rtId || merged.mcId || merged.imdbId || merged.malId || merged.anilistId
    ? { status: "hit", metadata: merged }
    : { status: "empty" };
}

async function resolveWikidataMetadata(
  source: string,
  kind: string,
  sourceId: string,
  preResolvedImdbId: string | null,
  preResolvedWikidataId: string | null,
): Promise<ParsedWikidataMetadata> {
  const empty: ParsedWikidataMetadata = {
    imdbId: preResolvedImdbId,
    rtId: null,
    mcId: null,
    malId: null,
    anilistId: null,
    scores: {
      imdb: null,
      rottenTomatoes: null,
      metacritic: null,
    },
  };

  const trimmedId = sourceId.trim();
  const safeNumericId = NUMERIC_ID_RE.test(trimmedId) ? trimmedId : null;
  const safeImdbId =
    preResolvedImdbId && IMDB_ID_RE.test(preResolvedImdbId) ? preResolvedImdbId : null;

  const apiOutcome = await resolveViaMediaWikiApi(
    source,
    kind,
    safeNumericId,
    safeImdbId,
    preResolvedWikidataId,
  );
  if (apiOutcome.status === "hit") return apiOutcome.metadata;
  if (apiOutcome.status === "empty") return empty;

  const clauses: string[] = [];
  if (source === "tmdb" && safeNumericId) {
    if (kind === "movie") {
      clauses.push(`{ ?item wdt:P4947 "${safeNumericId}" . }`);
    } else if (kind === "tv") {
      clauses.push(`{ ?item wdt:P4983 "${safeNumericId}" . }`);
    }
  } else if (source === "anilist" && safeNumericId) {
    clauses.push(`{ ?item wdt:P8729 "${safeNumericId}" . }`);
    clauses.push(`{ ?item wdt:P4086 "${safeNumericId}" . }`);
    clauses.push(
      `{ ?sub wdt:P8729 "${safeNumericId}" . ?sub (wdt:P179|wdt:P361|wdt:P144|^wdt:P527) ?item . }`,
    );
  }

  if (safeImdbId) {
    clauses.push(`{ ?item wdt:P345 "${safeImdbId}" . }`);
  }

  if (clauses.length === 0) return empty;

  const sparql = `
SELECT ?imdb ?rt ?mc ?mal ?al ?score ?by WHERE {
  ${clauses.join("\n  UNION\n  ")}
  OPTIONAL { ?item wdt:P345 ?imdb . }
  OPTIONAL { ?item wdt:P1258 ?rt . }
  OPTIONAL { ?item wdt:P1712 ?mc . }
  OPTIONAL { ?item wdt:P4086 ?mal . }
  OPTIONAL { ?item wdt:P8729 ?al . }
  OPTIONAL {
    ?item p:P444 ?stmt .
    ?stmt ps:P444 ?score .
    OPTIONAL { ?stmt pq:P447 ?by . }
  }
} LIMIT 24`;

  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
  const raw = await fetchJsonSafe(url, API_HEADERS);
  if (!raw || typeof raw !== "object") return empty;

  const results = (raw as { results?: { bindings?: unknown } }).results;
  const bindings = Array.isArray(results?.bindings) ? (results.bindings as WikidataBinding[]) : [];
  const parsed = parseWikidataBindings(bindings);
  return {
    ...parsed,
    imdbId: parsed.imdbId ?? safeImdbId,
  };
}

async function fetchAnilistGraphqlWithStatus(
  query: string,
  variables: Record<string, number>,
): Promise<{ ok: true; payload: unknown } | { ok: false; payload: null }> {
  try {
    const endpointUrl = new URL(serverEnv.ANILIST_API_URL);
    if (endpointUrl.protocol !== "https:") return { ok: false, payload: null };
    const res = await fetch(endpointUrl.toString(), {
      method: "POST",
      headers: {
        ...API_HEADERS,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: RATINGS_REVALIDATE_SECONDS },
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, payload: null };
    }
    const payload: unknown = await res.json();
    if (
      !payload ||
      typeof payload !== "object" ||
      !(payload as { data?: unknown }).data ||
      typeof (payload as { data?: unknown }).data !== "object"
    ) {
      return { ok: false, payload: null };
    }
    return { ok: true, payload };
  } catch {
    return { ok: false, payload: null };
  }
}

async function fetchAnilistDualRating(
  numericId: string,
): Promise<{ ok: boolean; payload: unknown }> {
  const id = Number.parseInt(numericId, 10);
  if (!Number.isFinite(id) || id <= 0) return { ok: false, payload: null };
  return fetchAnilistGraphqlWithStatus(ANILIST_DUAL_RATING_QUERY, { id });
}

async function fetchAnilistKnownRating(
  anilistId: string | null,
  malId: string | null,
): Promise<ParsedAnilistRating | null> {
  if (anilistId) {
    const id = Number.parseInt(anilistId, 10);
    if (Number.isFinite(id) && id > 0) {
      const res = await fetchAnilistGraphqlWithStatus(ANILIST_SINGLE_BY_ID_QUERY, { id });
      if (res.ok && res.payload && typeof res.payload === "object") {
        const media = (res.payload as { data?: { Media?: unknown } }).data?.Media;
        const parsed = parseAnilistRatingNode(media);
        if (parsed) return parsed;
      }
    }
  }
  if (malId) {
    const idMal = Number.parseInt(malId, 10);
    if (Number.isFinite(idMal) && idMal > 0) {
      const res = await fetchAnilistGraphqlWithStatus(ANILIST_SINGLE_BY_MAL_QUERY, { idMal });
      if (res.ok && res.payload && typeof res.payload === "object") {
        const media = (res.payload as { data?: { Media?: unknown } }).data?.Media;
        const parsed = parseAnilistRatingNode(media);
        if (parsed) return parsed;
      }
    }
  }
  return null;
}

async function fetchKitsuRating(
  malId: string | null,
  anilistId: string | null,
): Promise<{ score: string; url: string } | null> {
  const headers: Record<string, string> = {
    ...API_HEADERS,
    Accept: "application/vnd.api+json",
  };
  if (malId) {
    const url =
      `https://kitsu.io/api/edge/mappings?filter[externalSite]=myanimelist/anime` +
      `&filter[externalId]=${encodeURIComponent(malId)}&include=item`;
    const res = await fetchJsonWithStatus(url, headers);
    if (res.ok) {
      const parsed = parseKitsuMappingPayload(res.data);
      if (parsed) return parsed;
    }
  }
  if (anilistId) {
    const url =
      `https://kitsu.io/api/edge/mappings?filter[externalSite]=anilist/anime` +
      `&filter[externalId]=${encodeURIComponent(anilistId)}&include=item`;
    const res = await fetchJsonWithStatus(url, headers);
    if (res.ok) {
      const parsed = parseKitsuMappingPayload(res.data);
      if (parsed) return parsed;
    }
  }
  return null;
}

async function fetchCinemetaImdbRating(imdbId: string, kind: string): Promise<string | null> {
  if (!IMDB_ID_RE.test(imdbId)) return null;
  const primaryType = kind === "movie" ? "movie" : "series";
  const candidateTypes =
    kind === "anime" ? ([primaryType, "movie"] as const) : ([primaryType] as const);

  const payloads = await Promise.all(
    candidateTypes.map((mediaType) =>
      fetchJsonSafe(`https://v3-cinemeta.strem.io/meta/${mediaType}/${imdbId}.json`, API_HEADERS),
    ),
  );

  for (const raw of payloads) {
    if (!raw || typeof raw !== "object") continue;
    const meta = (raw as { meta?: { imdbRating?: unknown } }).meta;
    const rawRating = meta?.imdbRating;
    const parsed =
      typeof rawRating === "string" || typeof rawRating === "number"
        ? parseTenScaleScore(String(rawRating))
        : null;
    if (parsed) return parsed;
  }

  return null;
}

/**
 * Aggregates live ratings for a single movie, series, or anime from IMDb,
 * Rotten Tomatoes (critics + audience), Metacritic, MyAnimeList, AniList, and
 * Kitsu using TMDB external IDs, Wikidata MediaWiki API (with SPARQL fallback),
 * AniList GraphQL, Kitsu JSON:API, Cinemeta, OMDb (when configured), and public
 * Schema.org metadata — never requiring extra user keys.
 */
const loadAggregatedRatings = cache(
  async (source: string, kind: string, sourceId: string): Promise<OmdbRatings | null> => {
    if (source === "tmdb" && kind !== "movie" && kind !== "tv") return null;
    if (source === "anilist" && kind !== "anime") return null;
    if (source !== "tmdb" && source !== "anilist") return null;

    if (!NUMERIC_ID_RE.test(sourceId)) return null;
    const numericId = Number.parseInt(sourceId, 10);
    if (!Number.isSafeInteger(numericId) || numericId <= 0) return null;
    const safeNumericId = sourceId;

    let tmdbImdbId: string | null = null;
    let tmdbWikidataId: string | null = null;
    let wiki: ParsedWikidataMetadata;
    let anilistDualRes: { ok: boolean; payload: unknown } = { ok: true, payload: null };

    if (source === "tmdb") {
      if (kind === "movie" || kind === "tv") {
        const ext = await getExternalIds(numericId, kind).catch(() => ({
          imdbId: null,
          wikidataId: null,
        }));
        tmdbImdbId = ext.imdbId;
        tmdbWikidataId = ext.wikidataId;
      }
      wiki = await resolveWikidataMetadata(source, kind, safeNumericId, tmdbImdbId, tmdbWikidataId);
    } else {
      const [wikiRes, alDual] = await Promise.all([
        resolveWikidataMetadata(source, kind, safeNumericId, null, null),
        fetchAnilistDualRating(safeNumericId),
      ]);
      wiki = wikiRes;
      anilistDualRes = alDual;
    }

    const imdbId = wiki.imdbId ?? tmdbImdbId;
    const preAnilist =
      source === "anilist"
        ? parseAnilistDualQueryPayload(anilistDualRes.payload, wiki.anilistId)
        : null;
    const resolvedAnilistId =
      source === "anilist" ? (preAnilist?.anilistId ?? wiki.anilistId) : wiki.anilistId;
    const resolvedMalId =
      source === "anilist"
        ? (preAnilist?.malId ?? wiki.malId ?? (!anilistDualRes.ok ? safeNumericId : null))
        : wiki.malId;

    const rtUrl = wiki.rtId ? `https://www.rottentomatoes.com/${wiki.rtId}` : null;
    const mcUrl = wiki.mcId ? `https://www.metacritic.com/${wiki.mcId}/` : null;
    const imdbUrl =
      imdbId && IMDB_ID_RE.test(imdbId) ? `https://www.imdb.com/title/${imdbId}/` : null;

    const [omdb, cinemetaImdb, rtHtml, mcHtml, tmdbAnilist, malHtml, kitsu] = await Promise.all([
      imdbId ? getOmdbRatings(imdbId).catch(() => null) : Promise.resolve(null),
      imdbId ? fetchCinemetaImdbRating(imdbId, kind) : Promise.resolve(null),
      rtUrl ? fetchTextSafe(rtUrl, PUBLIC_WEB_HEADERS) : Promise.resolve(null),
      mcUrl ? fetchTextSafe(mcUrl, PUBLIC_WEB_HEADERS) : Promise.resolve(null),
      source === "tmdb" && (resolvedAnilistId || resolvedMalId)
        ? fetchAnilistKnownRating(resolvedAnilistId, resolvedMalId)
        : Promise.resolve(null),
      resolvedMalId
        ? fetchTextSafe(`https://myanimelist.net/anime/${resolvedMalId}`, PUBLIC_WEB_HEADERS)
        : Promise.resolve(null),
      resolvedMalId || resolvedAnilistId
        ? fetchKitsuRating(resolvedMalId, resolvedAnilistId)
        : Promise.resolve(null),
    ]);

    const rtParsed = rtHtml ? parseRottenTomatoesHtml(rtHtml) : { critics: null, audience: null };
    const mcParsed = mcHtml ? parseMetacriticHtml(mcHtml) : null;
    const anilistNode = preAnilist ?? tmdbAnilist;
    const malScore = malHtml ? parseMyAnimeListHtml(malHtml) : null;
    const malUrl =
      malScore && resolvedMalId ? `https://myanimelist.net/anime/${resolvedMalId}` : null;
    const anilistScore = anilistNode?.score ?? null;
    const anilistUrl = anilistScore ? (anilistNode?.url ?? null) : null;

    const ratings: OmdbRatings = {
      imdb: cinemetaImdb ?? omdb?.imdb ?? wiki.scores.imdb ?? null,
      imdbUrl,
      rottenTomatoes:
        rtParsed.critics ?? omdb?.rottenTomatoes ?? wiki.scores.rottenTomatoes ?? null,
      rottenTomatoesAudience: rtParsed.audience ?? null,
      rottenTomatoesUrl: rtUrl,
      metacritic: mcParsed ?? omdb?.metacritic ?? wiki.scores.metacritic ?? null,
      metacriticUrl: mcUrl,
      myAnimeList: malScore,
      myAnimeListUrl: malUrl,
      anilist: anilistScore,
      anilistUrl,
      kitsu: kitsu?.score ?? null,
      kitsuUrl: kitsu?.url ?? null,
    };

    return hasAnyExternalRating(ratings) ? ratings : null;
  },
);

export async function getAggregatedRatings(
  source: string,
  kind: string,
  sourceId: string,
): Promise<OmdbRatings | null> {
  return loadAggregatedRatings(source.trim(), kind.trim(), sourceId.trim());
}
