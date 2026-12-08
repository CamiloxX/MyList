import { type JikanAnime, jikanPoster, jikanTitle } from "@/lib/jikan/search";
import { tmdbImage } from "@/lib/tmdb/images";
import type { TmdbMovie, TmdbTv } from "@/lib/tmdb/schemas";
import type { LibraryMatchStatus, SimilarTitleItem } from "./types";

const DEFAULT_SIMILAR_LIMIT = 14;

function yearFromDate(raw: string | undefined): number | null {
  if (!raw || raw.length < 4) return null;
  const parsed = Number.parseInt(raw.slice(0, 4), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatScore(raw: number | null | undefined): string | null {
  return typeof raw === "number" && raw > 0 ? raw.toFixed(1) : null;
}

/**
 * Normalizes TMDB movie recommendations/similar payloads into deduplicated cards,
 * excluding the current movie itself.
 */
export function normalizeTmdbMovieSimilar(
  movies: ReadonlyArray<TmdbMovie>,
  currentSourceId: string,
  limit = DEFAULT_SIMILAR_LIMIT,
): SimilarTitleItem[] {
  if (!Number.isFinite(limit) || limit <= 0) return [];
  const seen = new Set<string>([currentSourceId]);
  const out: SimilarTitleItem[] = [];

  for (const m of movies) {
    const sourceId = String(m.id);
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const title = m.title.trim();
    if (!title) continue;

    out.push({
      key: `tmdb:movie:${sourceId}`,
      source: "tmdb",
      kind: "movie",
      sourceId,
      title,
      posterUrl: tmdbImage(m.poster_path, "w342"),
      year: yearFromDate(m.release_date),
      score: formatScore(m.vote_average),
      libraryItem: null,
      href: `/library/title/tmdb/movie/${sourceId}`,
    });
    if (out.length >= limit) break;
  }

  return out;
}

/**
 * Normalizes TMDB TV recommendations/similar payloads into deduplicated cards,
 * excluding the current series itself.
 */
export function normalizeTmdbTvSimilar(
  shows: ReadonlyArray<TmdbTv>,
  currentSourceId: string,
  limit = DEFAULT_SIMILAR_LIMIT,
): SimilarTitleItem[] {
  if (!Number.isFinite(limit) || limit <= 0) return [];
  const seen = new Set<string>([currentSourceId]);
  const out: SimilarTitleItem[] = [];

  for (const s of shows) {
    const sourceId = String(s.id);
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);
    const title = s.name.trim();
    if (!title) continue;

    out.push({
      key: `tmdb:tv:${sourceId}`,
      source: "tmdb",
      kind: "tv",
      sourceId,
      title,
      posterUrl: tmdbImage(s.poster_path, "w342"),
      year: yearFromDate(s.first_air_date),
      score: formatScore(s.vote_average),
      libraryItem: null,
      href: `/library/title/tmdb/tv/${sourceId}`,
    });
    if (out.length >= limit) break;
  }

  return out;
}

/**
 * Normalizes AniList anime recommendations into deduplicated cards, excluding
 * the current anime itself (by MAL ID or AniList ID).
 */
export function normalizeAnimeSimilar(
  animes: ReadonlyArray<JikanAnime>,
  currentSourceId: string,
  limit = DEFAULT_SIMILAR_LIMIT,
): SimilarTitleItem[] {
  if (!Number.isFinite(limit) || limit <= 0) return [];
  const seen = new Set<string>([currentSourceId]);
  const out: SimilarTitleItem[] = [];

  for (const a of animes) {
    const sourceId = String(a.mal_id);
    if (seen.has(sourceId)) continue;
    seen.add(sourceId);

    out.push({
      key: `anilist:anime:${sourceId}`,
      source: "anilist",
      kind: "anime",
      sourceId,
      title: jikanTitle(a),
      posterUrl: jikanPoster(a),
      year: a.year ?? null,
      score: formatScore(a.score),
      libraryItem: null,
      href: `/library/title/anilist/anime/${sourceId}`,
    });
    if (out.length >= limit) break;
  }

  return out;
}

export type MinimalSimilarLibraryRow = {
  id: string;
  source: string;
  source_id: string;
  kind: string;
  status: LibraryMatchStatus;
};

/**
 * Cross-references normalized similar titles against the signed-in user's
 * library rows so saved items link straight to `/library/[id]` with status pills.
 */
export function attachLibraryMatchesToSimilar(
  items: ReadonlyArray<SimilarTitleItem>,
  libraryRows: ReadonlyArray<MinimalSimilarLibraryRow>,
): SimilarTitleItem[] {
  const byKey = new Map<string, { id: string; status: LibraryMatchStatus }>();
  for (const row of libraryRows) {
    byKey.set(`${row.source}:${row.kind}:${row.source_id}`, {
      id: row.id,
      status: row.status,
    });
  }

  return items.map((item) => {
    const match = byKey.get(`${item.source}:${item.kind}:${item.sourceId}`) ?? null;
    if (!match) return item;
    return {
      ...item,
      libraryItem: match,
      href: `/library/${match.id}`,
    };
  });
}
