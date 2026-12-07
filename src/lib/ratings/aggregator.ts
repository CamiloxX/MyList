import "server-only";

import { cache } from "react";
import { getOmdbRatings } from "@/lib/omdb/client";
import type { OmdbRatings } from "@/lib/omdb/schemas";
import { getExternalIds } from "@/lib/tmdb/discover";
import {
  hasAnyExternalRating,
  IMDB_ID_RE,
  type ParsedWikidataMetadata,
  parseMetacriticHtml,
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

const PUBLIC_WEB_HEADERS: Record<string, string> = {
  "User-Agent": "Mozilla/5.0 (compatible; MyListMetadata/1.0; +https://my-list-henna.vercel.app)",
  "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
};

const API_HEADERS: Record<string, string> = {
  "User-Agent": "MyList/1.0 (https://my-list-henna.vercel.app; github.com/CamiloxX/MyList)",
  Accept: "application/json",
};

async function fetchTextSafe(url: string, headers: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: RATINGS_REVALIDATE_SECONDS },
    });
    if (!res.ok) return null;
    return await res.text();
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
    if (!res.ok) return { ok: false, data: null };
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
    scores: { ...primary.scores },
  };

  if ((!merged.rtId || !merged.mcId) && primary.parentQids.length > 0) {
    const parentsRes = await fetchWikidataEntities(primary.parentQids.slice(0, 3));
    if (parentsRes.ok && parentsRes.data) {
      const parents = parentsRes.data;
      merged = {
        imdbId: merged.imdbId ?? parents.imdbId,
        rtId: merged.rtId ?? parents.rtId,
        mcId: merged.mcId ?? parents.mcId,
        scores: {
          imdb: merged.scores.imdb ?? parents.scores.imdb,
          rottenTomatoes: merged.scores.rottenTomatoes ?? parents.scores.rottenTomatoes,
          metacritic: merged.scores.metacritic ?? parents.scores.metacritic,
        },
      };
    }
  }

  return merged.rtId || merged.mcId || merged.imdbId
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
    scores: {
      imdb: null,
      rottenTomatoes: null,
      metacritic: null,
    },
  };

  const trimmedId = sourceId.trim();
  const safeNumericId = /^\d+$/.test(trimmedId) ? trimmedId : null;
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
    clauses.push(
      `{ ?sub wdt:P8729 "${safeNumericId}" . ?sub (wdt:P179|wdt:P361|wdt:P144|^wdt:P527) ?item . }`,
    );
  }

  if (safeImdbId) {
    clauses.push(`{ ?item wdt:P345 "${safeImdbId}" . }`);
  }

  if (clauses.length === 0) return empty;

  const sparql = `
SELECT ?imdb ?rt ?mc ?score ?by WHERE {
  ${clauses.join("\n  UNION\n  ")}
  OPTIONAL { ?item wdt:P345 ?imdb . }
  OPTIONAL { ?item wdt:P1258 ?rt . }
  OPTIONAL { ?item wdt:P1712 ?mc . }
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

async function fetchCinemetaImdbRating(imdbId: string, kind: string): Promise<string | null> {
  if (!IMDB_ID_RE.test(imdbId)) return null;
  const primaryType = kind === "movie" ? "movie" : "series";
  const candidateTypes =
    kind === "anime" ? ([primaryType, "movie"] as const) : ([primaryType] as const);

  for (const mediaType of candidateTypes) {
    const raw = await fetchJsonSafe(
      `https://v3-cinemeta.strem.io/meta/${mediaType}/${imdbId}.json`,
      API_HEADERS,
    );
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
 * Rotten Tomatoes (critics + audience), and Metacritic using TMDB external
 * IDs, Wikidata MediaWiki API (with SPARQL fallback), Cinemeta, OMDb (when
 * configured), and public Schema.org metadata — never requiring extra user keys.
 */
const loadAggregatedRatings = cache(
  async (source: string, kind: string, sourceId: string): Promise<OmdbRatings | null> => {
    if (source !== "tmdb" && source !== "anilist") return null;

    let tmdbImdbId: string | null = null;
    let tmdbWikidataId: string | null = null;
    if (source === "tmdb" && (kind === "movie" || kind === "tv")) {
      const numericId = Number.parseInt(sourceId, 10);
      if (Number.isFinite(numericId)) {
        const ext = await getExternalIds(numericId, kind).catch(() => ({
          imdbId: null,
          wikidataId: null,
        }));
        tmdbImdbId = ext.imdbId;
        tmdbWikidataId = ext.wikidataId;
      }
    }

    const wiki = await resolveWikidataMetadata(source, kind, sourceId, tmdbImdbId, tmdbWikidataId);
    const imdbId = wiki.imdbId ?? tmdbImdbId;

    const rtUrl = wiki.rtId ? `https://www.rottentomatoes.com/${wiki.rtId}` : null;
    const mcUrl = wiki.mcId ? `https://www.metacritic.com/${wiki.mcId}/` : null;
    const imdbUrl =
      imdbId && IMDB_ID_RE.test(imdbId) ? `https://www.imdb.com/title/${imdbId}/` : null;

    const [omdb, cinemetaImdb, rtHtml, mcHtml] = await Promise.all([
      imdbId ? getOmdbRatings(imdbId).catch(() => null) : Promise.resolve(null),
      imdbId ? fetchCinemetaImdbRating(imdbId, kind) : Promise.resolve(null),
      rtUrl ? fetchTextSafe(rtUrl, PUBLIC_WEB_HEADERS) : Promise.resolve(null),
      mcUrl ? fetchTextSafe(mcUrl, PUBLIC_WEB_HEADERS) : Promise.resolve(null),
    ]);

    const rtParsed = rtHtml ? parseRottenTomatoesHtml(rtHtml) : { critics: null, audience: null };
    const mcParsed = mcHtml ? parseMetacriticHtml(mcHtml) : null;

    const ratings: OmdbRatings = {
      imdb: cinemetaImdb ?? omdb?.imdb ?? wiki.scores.imdb ?? null,
      imdbUrl,
      rottenTomatoes:
        rtParsed.critics ?? omdb?.rottenTomatoes ?? wiki.scores.rottenTomatoes ?? null,
      rottenTomatoesAudience: rtParsed.audience ?? null,
      rottenTomatoesUrl: rtUrl,
      metacritic: mcParsed ?? omdb?.metacritic ?? wiki.scores.metacritic ?? null,
      metacriticUrl: mcUrl,
    };

    return hasAnyExternalRating(ratings) ? ratings : null;
  },
);

export async function getAggregatedRatings(
  source: string,
  kind: string,
  sourceId: string,
): Promise<OmdbRatings | null> {
  return loadAggregatedRatings(source, kind, sourceId);
}
