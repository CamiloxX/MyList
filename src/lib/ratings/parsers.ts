import type { OmdbRatings } from "@/lib/omdb/schemas";

export const IMDB_ID_RE = /^tt\d{5,12}$/;
export const RT_ID_RE = /^(m|tv)\/[a-z0-9_-]+$/i;
export const MC_ID_RE = /^(movie|tv)\/[a-z0-9-]+$/i;
export const FA_ID_RE = /^\d{3,9}$/;

export type WikidataBinding = Record<string, { value?: string } | undefined>;

export type WikidataScoreMap = {
  imdb: string | null;
  rottenTomatoes: string | null;
  metacritic: string | null;
  filmaffinity: string | null;
};

export type ParsedWikidataMetadata = {
  imdbId: string | null;
  rtId: string | null;
  mcId: string | null;
  faId: string | null;
  scores: WikidataScoreMap;
};

const WIKIDATA_SOURCE_QIDS = {
  imdb: "Q37312",
  rottenTomatoes: "Q105584",
  metacritic: "Q150248",
  filmaffinity: "Q2638147",
} as const;

export function parseTenScaleScore(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = /^(\d+(?:[.,]\d+)?)/.exec(raw.trim());
  if (!match?.[1]) return null;
  const num = Number.parseFloat(match[1].replace(",", "."));
  if (!Number.isFinite(num) || num <= 0 || num > 10) return null;
  return num.toFixed(1);
}

export function parseHundredScaleScore(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = /^(\d+(?:[.,]\d+)?)/.exec(raw.trim());
  if (!match?.[1]) return null;
  const num = Number.parseFloat(match[1].replace(",", "."));
  if (!Number.isFinite(num) || num < 0 || num > 100) return null;
  return String(Math.round(num));
}

function entitySuffix(uri: string | undefined): string | null {
  if (!uri) return null;
  const idx = uri.lastIndexOf("/");
  return idx >= 0 ? uri.slice(idx + 1) : uri;
}

/**
 * Normalizes Wikidata SPARQL bindings into external platform identifiers
 * (IMDb, Rotten Tomatoes, Metacritic, FilmAffinity) and any fallback P444
 * review scores attached by recognized aggregator entities.
 */
export function parseWikidataBindings(
  bindings: ReadonlyArray<WikidataBinding>,
): ParsedWikidataMetadata {
  let imdbId: string | null = null;
  let rtId: string | null = null;
  let mcId: string | null = null;
  let faId: string | null = null;

  const scores: WikidataScoreMap = {
    imdb: null,
    rottenTomatoes: null,
    metacritic: null,
    filmaffinity: null,
  };

  for (const row of bindings) {
    const rawImdb = row.imdb?.value?.trim();
    if (!imdbId && rawImdb && IMDB_ID_RE.test(rawImdb)) {
      imdbId = rawImdb;
    }

    const rawRt = row.rt?.value?.trim().replace(/^\/+|\/+$/g, "");
    if (!rtId && rawRt && RT_ID_RE.test(rawRt)) {
      rtId = rawRt;
    }

    const rawMc = row.mc?.value?.trim().replace(/^\/+|\/+$/g, "");
    if (!mcId && rawMc && MC_ID_RE.test(rawMc)) {
      mcId = rawMc;
    }

    const rawFa = row.fa?.value?.trim();
    if (!faId && rawFa && FA_ID_RE.test(rawFa)) {
      faId = rawFa;
    }

    const scoreRaw = row.score?.value;
    const byQid = entitySuffix(row.by?.value);
    if (!scoreRaw || !byQid) continue;

    if (byQid === WIKIDATA_SOURCE_QIDS.imdb && !scores.imdb) {
      scores.imdb = parseTenScaleScore(scoreRaw);
    } else if (byQid === WIKIDATA_SOURCE_QIDS.rottenTomatoes && !scores.rottenTomatoes) {
      scores.rottenTomatoes = parseHundredScaleScore(scoreRaw);
    } else if (byQid === WIKIDATA_SOURCE_QIDS.metacritic && !scores.metacritic) {
      scores.metacritic = parseHundredScaleScore(scoreRaw);
    } else if (byQid === WIKIDATA_SOURCE_QIDS.filmaffinity && !scores.filmaffinity) {
      scores.filmaffinity = parseTenScaleScore(scoreRaw);
    }
  }

  return { imdbId, rtId, mcId, faId, scores };
}

/**
 * Extracts Tomatometer (critics %) and Popcornmeter (audience %) from a public
 * Rotten Tomatoes title page, checking embedded JSON blocks first and falling
 * back to Schema.org `AggregateRating` JSON-LD for critics.
 */
export function parseRottenTomatoesHtml(html: string): {
  critics: string | null;
  audience: string | null;
} {
  let critics: string | null = null;
  let audience: string | null = null;

  const criticsMatch = /"criticsScore"\s*:\s*\{[^}]*?"scorePercent"\s*:\s*"(\d{1,3})%"/.exec(html);
  if (criticsMatch?.[1]) {
    critics = parseHundredScaleScore(criticsMatch[1]);
  }

  const audienceMatch = /"audienceScore"\s*:\s*\{[^}]*?"scorePercent"\s*:\s*"(\d{1,3})%"/.exec(
    html,
  );
  if (audienceMatch?.[1]) {
    audience = parseHundredScaleScore(audienceMatch[1]);
  }

  if (!critics) {
    const ldScripts = extractJsonLdBlocks(html);
    for (const block of ldScripts) {
      const ratingValue = readAggregateRatingValue(block);
      if (ratingValue !== null) {
        critics = parseHundredScaleScore(String(ratingValue));
        if (critics) break;
      }
    }
  }

  return { critics, audience };
}

/**
 * Extracts Metascore (0–100) from Schema.org `AggregateRating` JSON-LD on a
 * public Metacritic title page.
 */
export function parseMetacriticHtml(html: string): string | null {
  for (const block of extractJsonLdBlocks(html)) {
    const ratingValue = readAggregateRatingValue(block);
    if (ratingValue !== null) {
      const parsed = parseHundredScaleScore(String(ratingValue));
      if (parsed) return parsed;
    }
  }
  return null;
}

/**
 * Extracts FilmAffinity's 1–10 community rating from `id="movie-rat-avg"` on a
 * public FilmAffinity Spanish film/series page.
 */
export function parseFilmaffinityHtml(html: string): string | null {
  const forward =
    /id=["']movie-rat-avg["'][^>]*?content=["'](\d+(?:[.,]\d+)?)["']/i.exec(html) ??
    /content=["'](\d+(?:[.,]\d+)?)["'][^>]*?id=["']movie-rat-avg["']/i.exec(html);
  return parseTenScaleScore(forward?.[1]);
}

export function hasAnyExternalRating(ratings: OmdbRatings | null | undefined): boolean {
  if (!ratings) return false;
  return [
    ratings.imdb,
    ratings.rottenTomatoes,
    ratings.rottenTomatoesAudience,
    ratings.filmaffinity,
    ratings.metacritic,
  ].some((val) => {
    if (!val) return false;
    return Number.isFinite(Number.parseFloat(val));
  });
}

function extractJsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(regex)) {
    const raw = match[1]?.trim();
    if (!raw) continue;
    try {
      blocks.push(JSON.parse(raw));
    } catch {
      // Ignore malformed JSON-LD blocks on external pages.
    }
  }
  return blocks;
}

function readAggregateRatingValue(node: unknown): number | string | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const nested = readAggregateRatingValue(item);
      if (nested !== null) return nested;
    }
    return null;
  }

  const record = node as Record<string, unknown>;
  const agg = record.aggregateRating;
  if (agg && typeof agg === "object" && !Array.isArray(agg)) {
    const val = (agg as Record<string, unknown>).ratingValue;
    if (typeof val === "number" || typeof val === "string") {
      return val;
    }
  }
  return null;
}
