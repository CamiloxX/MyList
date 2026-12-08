import type { OmdbRatings } from "@/lib/omdb/schemas";

export const IMDB_ID_RE = /^tt\d{5,12}$/;
export const RT_ID_RE = /^(m|tv)\/[a-z0-9_-]+$/i;
export const MC_ID_RE = /^(movie|tv)\/[a-z0-9-]+$/i;
export const NUMERIC_ID_RE = /^\d+$/;
export const KITSU_SLUG_RE = /^[a-z0-9-]+$/i;
export const WIKIDATA_QID_RE = /^Q\d+$/;

export type WikidataBinding = Record<string, { value?: string } | undefined>;

export type WikidataScoreMap = {
  imdb: string | null;
  rottenTomatoes: string | null;
  metacritic: string | null;
};

export type ParsedWikidataMetadata = {
  imdbId: string | null;
  rtId: string | null;
  mcId: string | null;
  malId: string | null;
  anilistId: string | null;
  scores: WikidataScoreMap;
};

const WIKIDATA_SOURCE_QIDS = {
  imdb: "Q37312",
  rottenTomatoes: "Q105584",
  metacritic: "Q150248",
} as const;

export function parseTenScaleScore(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = /^(\d+(?:[.,]\d+)?)/.exec(raw.trim());
  if (!match?.[1]) return null;
  const num = Number.parseFloat(match[1].replace(",", "."));
  if (!Number.isFinite(num) || num <= 0 || num > 10) return null;
  return num.toFixed(1);
}

export function parseTenScaleTwoDecimalScore(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = /^(\d+(?:[.,]\d+)?)/.exec(raw.trim());
  if (!match?.[1]) return null;
  const num = Number.parseFloat(match[1].replace(",", "."));
  if (!Number.isFinite(num) || num <= 0 || num > 10) return null;
  return num.toFixed(2);
}

export function parseHundredScaleScore(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = /^(\d+(?:[.,]\d+)?)/.exec(raw.trim());
  if (!match?.[1]) return null;
  const num = Number.parseFloat(match[1].replace(",", "."));
  if (!Number.isFinite(num) || num < 0 || num > 100) return null;
  return String(Math.round(num));
}

export function parsePositiveHundredScaleScore(
  raw: string | number | null | undefined,
): string | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;
  const match = /^(\d+(?:[.,]\d+)?)/.exec(str);
  if (!match?.[1]) return null;
  const num = Number.parseFloat(match[1].replace(",", "."));
  if (!Number.isFinite(num) || num <= 0 || num > 100) return null;
  return String(Math.round(num));
}

function entitySuffix(uri: string | undefined): string | null {
  if (!uri) return null;
  const idx = uri.lastIndexOf("/");
  return idx >= 0 ? uri.slice(idx + 1) : uri;
}

/**
 * Normalizes Wikidata SPARQL bindings into external platform identifiers
 * (IMDb, Rotten Tomatoes, Metacritic, MyAnimeList, AniList) and any fallback
 * P444 review scores attached by recognized aggregator entities.
 */
export function parseWikidataBindings(
  bindings: ReadonlyArray<WikidataBinding>,
): ParsedWikidataMetadata {
  let imdbId: string | null = null;
  let rtId: string | null = null;
  let mcId: string | null = null;
  let malId: string | null = null;
  let anilistId: string | null = null;

  const scores: WikidataScoreMap = {
    imdb: null,
    rottenTomatoes: null,
    metacritic: null,
  };

  for (const row of bindings) {
    if (!row || typeof row !== "object") continue;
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

    const rawMal = row.mal?.value?.trim();
    if (!malId && rawMal && NUMERIC_ID_RE.test(rawMal)) {
      malId = rawMal;
    }

    const rawAl = row.al?.value?.trim();
    if (!anilistId && rawAl && NUMERIC_ID_RE.test(rawAl)) {
      anilistId = rawAl;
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
    }
  }

  return { imdbId, rtId, mcId, malId, anilistId, scores };
}

type RawClaimStatement = {
  rank?: unknown;
  mainsnak?: {
    datavalue?: {
      value?: unknown;
    };
  };
  qualifiers?: Record<string, Array<{ datavalue?: { value?: unknown } }> | undefined>;
};

function readClaimsMap(entity: unknown): Record<string, RawClaimStatement[] | undefined> | null {
  if (!entity || typeof entity !== "object") return null;
  const claims = (entity as { claims?: unknown }).claims;
  if (!claims || typeof claims !== "object") return null;
  return claims as Record<string, RawClaimStatement[] | undefined>;
}

function activeStatements(statements: ReadonlyArray<RawClaimStatement> | undefined) {
  if (!Array.isArray(statements) || statements.length === 0) return [];
  const filtered = statements.filter((stmt) => stmt && stmt.rank !== "deprecated");
  // Wikidata gives canonical/updated external slugs "preferred" rank over legacy "normal" entries.
  return filtered.sort((a, b) => {
    const scoreA = a.rank === "preferred" ? 0 : 1;
    const scoreB = b.rank === "preferred" ? 0 : 1;
    return scoreA - scoreB;
  });
}

function readFirstStringClaim(
  claims: Record<string, RawClaimStatement[] | undefined>,
  prop: string,
  pattern: RegExp,
  stripSlashes = false,
): string | null {
  for (const stmt of activeStatements(claims[prop])) {
    const rawVal = stmt.mainsnak?.datavalue?.value;
    if (typeof rawVal !== "string") continue;
    const cleaned = stripSlashes ? rawVal.trim().replace(/^\/+|\/+$/g, "") : rawVal.trim();
    if (pattern.test(cleaned)) return cleaned;
  }
  return null;
}

function readEntityValueId(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const id = (value as { id?: unknown }).id;
  return typeof id === "string" && WIKIDATA_QID_RE.test(id) ? id : null;
}

/**
 * Normalizes Wikidata MediaWiki `wbgetentities` JSON (`props=claims`) into
 * external platform identifiers (IMDb, Rotten Tomatoes, Metacritic,
 * MyAnimeList, AniList), P444 fallback scores, and parent entity QIDs
 * (`P179`, `P361`, `P144`) so anime season entries can fall back to their
 * parent series.
 */
export function parseWikidataEntities(
  payload: unknown,
  orderedQids?: ReadonlyArray<string>,
): ParsedWikidataMetadata & { parentQids: string[] } {
  let imdbId: string | null = null;
  let rtId: string | null = null;
  let mcId: string | null = null;
  let malId: string | null = null;
  let anilistId: string | null = null;
  const parentQids: string[] = [];
  const scores: WikidataScoreMap = {
    imdb: null,
    rottenTomatoes: null,
    metacritic: null,
  };

  if (!payload || typeof payload !== "object") {
    return { imdbId, rtId, mcId, malId, anilistId, scores, parentQids };
  }

  const entities = (payload as { entities?: unknown }).entities;
  if (!entities || typeof entities !== "object") {
    return { imdbId, rtId, mcId, malId, anilistId, scores, parentQids };
  }

  const entityMap = entities as Record<string, unknown>;
  const keys = orderedQids && orderedQids.length > 0 ? orderedQids : Object.keys(entityMap);

  for (const qid of keys) {
    const claims = readClaimsMap(entityMap[qid]);
    if (!claims) continue;

    if (!imdbId) {
      imdbId = readFirstStringClaim(claims, "P345", IMDB_ID_RE);
    }
    if (!rtId) {
      rtId = readFirstStringClaim(claims, "P1258", RT_ID_RE, true);
    }
    if (!mcId) {
      mcId = readFirstStringClaim(claims, "P1712", MC_ID_RE, true);
    }
    if (!malId) {
      malId = readFirstStringClaim(claims, "P4086", NUMERIC_ID_RE);
    }
    if (!anilistId) {
      anilistId = readFirstStringClaim(claims, "P8729", NUMERIC_ID_RE);
    }

    for (const stmt of activeStatements(claims.P444)) {
      const scoreRaw = stmt.mainsnak?.datavalue?.value;
      if (typeof scoreRaw !== "string") continue;
      const p447Qualifiers = stmt.qualifiers?.P447;
      const byQid = Array.isArray(p447Qualifiers)
        ? readEntityValueId(p447Qualifiers[0]?.datavalue?.value)
        : null;
      if (!byQid) continue;

      if (byQid === WIKIDATA_SOURCE_QIDS.imdb && !scores.imdb) {
        scores.imdb = parseTenScaleScore(scoreRaw);
      } else if (byQid === WIKIDATA_SOURCE_QIDS.rottenTomatoes && !scores.rottenTomatoes) {
        scores.rottenTomatoes = parseHundredScaleScore(scoreRaw);
      } else if (byQid === WIKIDATA_SOURCE_QIDS.metacritic && !scores.metacritic) {
        scores.metacritic = parseHundredScaleScore(scoreRaw);
      }
    }

    for (const prop of ["P179", "P361", "P144"] as const) {
      for (const stmt of activeStatements(claims[prop])) {
        const parentQid = readEntityValueId(stmt.mainsnak?.datavalue?.value);
        if (parentQid && !parentQids.includes(parentQid)) {
          parentQids.push(parentQid);
        }
      }
    }
  }

  return { imdbId, rtId, mcId, malId, anilistId, scores, parentQids };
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
      const info = readAggregateRatingInfo(block);
      if (info) {
        critics = parseAggregateHundredScore(info);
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
    const info = readAggregateRatingInfo(block);
    if (info) {
      const parsed = parseAggregateHundredScore(info);
      if (parsed) return parsed;
    }
  }
  return null;
}

/**
 * Extracts MyAnimeList community score (1.00–10.00) from a public anime page
 * using Schema.org microdata (`itemprop="ratingValue"`), JSON-LD fallback, or
 * `.score-label` element text. Returns `null` when unrated (`N/A` or `0`).
 */
export function parseMyAnimeListHtml(html: string): string | null {
  const itempropTextMatch = /itemprop=["']ratingValue["'][^>]*>\s*(\d+(?:[.,]\d+)?)\s*</i.exec(
    html,
  );
  if (itempropTextMatch?.[1]) {
    const parsed = parseTenScaleTwoDecimalScore(itempropTextMatch[1]);
    if (parsed) return parsed;
  }

  const itempropMetaMatch =
    /<meta[^>]*itemprop=["']ratingValue["'][^>]*content=["'](\d+(?:[.,]\d+)?)["']/i.exec(html);
  if (itempropMetaMatch?.[1]) {
    const parsed = parseTenScaleTwoDecimalScore(itempropMetaMatch[1]);
    if (parsed) return parsed;
  }

  for (const block of extractJsonLdBlocks(html)) {
    const ratingValue = readAggregateRatingValue(block);
    if (ratingValue !== null) {
      const parsed = parseTenScaleTwoDecimalScore(String(ratingValue));
      if (parsed) return parsed;
    }
  }

  const scoreLabelMatch =
    /class=["'][^"']*\bscore-label\b[^"']*["'][^>]*>\s*(\d+(?:[.,]\d+)?)\s*</i.exec(html);
  if (scoreLabelMatch?.[1]) {
    const parsed = parseTenScaleTwoDecimalScore(scoreLabelMatch[1]);
    if (parsed) return parsed;
  }

  return null;
}

export type ParsedAnilistRating = {
  anilistId: string;
  malId: string | null;
  score: string | null;
  url: string;
};

/**
 * Normalizes a single AniList `Media` node (`id`, `idMal`, `averageScore`,
 * `meanScore`, `siteUrl`) into a canonical ID bridge and 0–100% score.
 */
export function parseAnilistRatingNode(node: unknown): ParsedAnilistRating | null {
  if (!node || typeof node !== "object") return null;
  const record = node as Record<string, unknown>;
  const rawId = record.id;
  if (typeof rawId !== "number" || !Number.isInteger(rawId) || rawId <= 0) return null;

  const anilistId = String(rawId);
  const rawMalId = record.idMal;
  const malId =
    typeof rawMalId === "number" && Number.isInteger(rawMalId) && rawMalId > 0
      ? String(rawMalId)
      : null;

  const rawAvg =
    typeof record.averageScore === "number" || typeof record.averageScore === "string"
      ? record.averageScore
      : null;
  const rawMean =
    typeof record.meanScore === "number" || typeof record.meanScore === "string"
      ? record.meanScore
      : null;

  const score = parsePositiveHundredScaleScore(rawAvg ?? rawMean);
  const rawUrl = record.siteUrl;
  const url =
    typeof rawUrl === "string" && rawUrl.startsWith("https://anilist.co/anime/")
      ? rawUrl
      : `https://anilist.co/anime/${anilistId}`;

  return { anilistId, malId, score, url };
}

/**
 * Resolves either a wrapped (`{ data: { byMal, byAl } }`) or unwrapped
 * (`{ byMal, byAl }`) AniList dual-lookup response into a single normalized
 * `ParsedAnilistRating`, preferring an explicit `preferredAnilistId` when matched.
 */
export function parseAnilistDualQueryPayload(
  payload: unknown,
  preferredAnilistId?: string | null,
): ParsedAnilistRating | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const container =
    root.data && typeof root.data === "object" ? (root.data as Record<string, unknown>) : root;

  const readFirstMedia = (branchKey: "byMal" | "byAl"): ParsedAnilistRating | null => {
    const branch = container[branchKey];
    if (!branch || typeof branch !== "object") return null;
    const media = (branch as { media?: unknown }).media;
    if (!Array.isArray(media) || media.length === 0) return null;
    return parseAnilistRatingNode(media[0]);
  };

  const byMalNode = readFirstMedia("byMal");
  const byAlNode = readFirstMedia("byAl");

  if (preferredAnilistId && byAlNode?.anilistId === preferredAnilistId) {
    return byAlNode;
  }

  return byMalNode ?? byAlNode ?? null;
}

/**
 * Normalizes a Kitsu `mappings?include=item` JSON:API response into an integer
 * community percentage (`averageRating`) and canonical `kitsu.app` URL.
 */
export function parseKitsuMappingPayload(payload: unknown): { score: string; url: string } | null {
  if (!payload || typeof payload !== "object") return null;
  const included = (payload as { included?: unknown }).included;
  if (!Array.isArray(included) || included.length === 0) return null;

  const objects = included.filter((entry): entry is Record<string, unknown> =>
    Boolean(entry && typeof entry === "object"),
  );
  const item =
    objects.find((entry) => entry.type === "anime") ??
    objects.find((entry) => entry.attributes && typeof entry.attributes === "object") ??
    null;
  if (!item) return null;

  const attrs =
    item.attributes && typeof item.attributes === "object"
      ? (item.attributes as Record<string, unknown>)
      : null;
  if (!attrs) return null;

  const rawRating =
    typeof attrs.averageRating === "string" || typeof attrs.averageRating === "number"
      ? attrs.averageRating
      : null;
  const score = parsePositiveHundredScaleScore(rawRating);
  if (!score) return null;

  const rawSlug = typeof attrs.slug === "string" ? attrs.slug.trim() : "";
  const slug = rawSlug && KITSU_SLUG_RE.test(rawSlug) ? rawSlug : null;
  const rawId = typeof item.id === "string" ? item.id.trim() : "";
  const fallbackId = rawId && NUMERIC_ID_RE.test(rawId) ? rawId : null;
  const pathPart = slug ?? fallbackId;
  if (!pathPart) return null;

  return {
    score,
    url: `https://kitsu.app/anime/${pathPart}`,
  };
}

export function hasAnyExternalRating(ratings: OmdbRatings | null | undefined): boolean {
  if (!ratings) return false;
  return [
    ratings.imdb,
    ratings.rottenTomatoes,
    ratings.rottenTomatoesAudience,
    ratings.metacritic,
    ratings.myAnimeList,
    ratings.anilist,
    ratings.kitsu,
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

type AggregateRatingInfo = {
  value: number | string;
  bestRating: number | string | null;
};

function readAggregateRatingInfo(node: unknown): AggregateRatingInfo | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const nested = readAggregateRatingInfo(item);
      if (nested !== null) return nested;
    }
    return null;
  }

  const record = node as Record<string, unknown>;
  const agg = record.aggregateRating;
  if (agg && typeof agg === "object" && !Array.isArray(agg)) {
    const aggRecord = agg as Record<string, unknown>;
    const val = aggRecord.ratingValue;
    if (typeof val === "number" || typeof val === "string") {
      const best =
        typeof aggRecord.bestRating === "number" || typeof aggRecord.bestRating === "string"
          ? aggRecord.bestRating
          : null;
      return { value: val, bestRating: best };
    }
  }
  return null;
}

function parseAggregateHundredScore(info: AggregateRatingInfo): string | null {
  const bestNum =
    info.bestRating !== null ? Number.parseFloat(String(info.bestRating).trim()) : null;
  if (bestNum === 10) {
    const valNum = Number.parseFloat(String(info.value).trim().replace(",", "."));
    if (Number.isFinite(valNum) && valNum >= 0 && valNum <= 10) {
      return String(Math.round(valNum * 10));
    }
  }
  return parseHundredScaleScore(String(info.value));
}

function readAggregateRatingValue(node: unknown): number | string | null {
  return readAggregateRatingInfo(node)?.value ?? null;
}
