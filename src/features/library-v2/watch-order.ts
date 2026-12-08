import "server-only";

import { libraryItemKey } from "@/features/library/queries";
import { getJikanAnimeById } from "@/lib/jikan/anime";
import { type FranchiseNode, traverseAnimeFranchise } from "@/lib/jikan/relations";
import { jikanPoster, jikanTitle } from "@/lib/jikan/search";
import { createClient } from "@/lib/supabase/server";
import {
  getMovieCollectionId,
  getTmdbCollection,
  getTmdbMovieBrief,
  getTmdbTvBrief,
} from "@/lib/tmdb/collection";
import { tmdbImage } from "@/lib/tmdb/images";
import { type CuratedEntryData, FRANCHISE_ENTRY_DATA } from "./curated-franchise-data";
import { type CuratedEntry, findCuratedFranchise } from "./curated-franchises";

export type WatchOrderEntry = {
  source: "tmdb" | "anilist";
  kind: "movie" | "tv" | "anime";
  sourceId: string;
  title: string;
  posterUrl: string | null;
  year: number | null;
  isCurrent: boolean;
  /** Raw MAL relation to its parent (anime only), localized by the component. */
  relationLabel?: string | null;
};

export type WatchOrderKind = "story" | "release" | "chronological";

export type WatchOrderResult = {
  franchiseName: string;
  /** At least one order; the component shows a toggle when there's more than one. */
  orders: Partial<Record<WatchOrderKind, WatchOrderEntry[]>>;
};

function yearFromDate(date: string | null | undefined): number | null {
  if (!date) return null;
  const y = Number.parseInt(date.slice(0, 4), 10);
  return Number.isFinite(y) ? y : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Resolves a curated franchise's entries from the pre-resolved data file
 * (FRANCHISE_ENTRY_DATA) — zero network at request time, so the timeline renders
 * instantly. Any entry missing from the data file (e.g. franchises edited but the
 * file not regenerated) falls back to a live fetch, paced by `paceMs` to respect
 * the source's rate limit.
 */
async function resolveCuratedEntries(
  list: readonly CuratedEntry[],
  currentId: string,
  fetchMissing: (e: CuratedEntry) => Promise<CuratedEntryData>,
  paceMs: number,
): Promise<WatchOrderEntry[]> {
  const out: WatchOrderEntry[] = [];
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    if (!e) continue;
    const cached = FRANCHISE_ENTRY_DATA[`${e.source}:${e.kind}:${e.sourceId}`];
    const data = cached ?? (await fetchMissing(e));
    if (!cached && paceMs > 0 && i < list.length - 1) await sleep(paceMs);
    out.push({
      source: e.source,
      kind: e.kind,
      sourceId: e.sourceId,
      title: data.title,
      posterUrl: data.posterUrl,
      year: data.year,
      isCurrent: e.sourceId === currentId,
    });
  }
  return out;
}

/**
 * Builds the franchise watch order(s) for a title, or null when it isn't part of
 * a franchise we can resolve. Movies use TMDB collections (release) plus a curated
 * chronological order when known; anime walks the Jikan relations graph.
 */
export async function getWatchOrder(
  source: string,
  kind: string,
  sourceId: string,
): Promise<WatchOrderResult | null> {
  if (!/^\d+$/.test(sourceId)) return null;
  const num = Number.parseInt(sourceId, 10);
  if (!Number.isFinite(num) || num <= 0) return null;

  if (source === "anilist" && kind === "anime") return getAnimeWatchOrder(sourceId);
  if (source === "tmdb" && kind === "movie") return getMovieWatchOrder(sourceId);
  if (source === "tmdb" && kind === "tv") return getTvWatchOrder(sourceId);
  return null;
}

// --- Movies --------------------------------------------------------------

async function getMovieWatchOrder(movieId: string): Promise<WatchOrderResult | null> {
  const curated = findCuratedFranchise("tmdb", "movie", movieId);
  if (curated) {
    const chronological = await resolveCuratedEntries(
      curated.chronological,
      movieId,
      async (e) => {
        const b = await getTmdbMovieBrief(e.sourceId);
        return {
          title: b?.title ?? `#${e.sourceId}`,
          posterUrl: tmdbImage(b?.posterPath, "w342"),
          year: yearFromDate(b?.releaseDate),
        };
      },
      0,
    );
    if (chronological.length < 2) return null;
    const release = [...chronological].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
    return { franchiseName: curated.name, orders: { chronological, release } };
  }

  const ref = await getMovieCollectionId(movieId);
  if (!ref) return null;
  const collection = await getTmdbCollection(ref.id);
  if (!collection || collection.parts.length < 2) return null;

  const release: WatchOrderEntry[] = collection.parts
    .map((p) => ({
      source: "tmdb" as const,
      kind: "movie" as const,
      sourceId: String(p.id),
      title: p.title,
      posterUrl: tmdbImage(p.poster_path, "w185"),
      year: yearFromDate(p.release_date),
      isCurrent: String(p.id) === movieId,
    }))
    .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));

  return { franchiseName: collection.name, orders: { release } };
}

// --- TV ------------------------------------------------------------------

// TV franchises are curated-only (TMDB has no cross-series "collection"), so a
// title not in the curated list returns null. Entry data is pre-resolved like
// the others, with a live /tv fallback for ids not yet generated.
async function getTvWatchOrder(tvId: string): Promise<WatchOrderResult | null> {
  const curated = findCuratedFranchise("tmdb", "tv", tvId);
  if (!curated) return null;
  const chronological = await resolveCuratedEntries(
    curated.chronological,
    tvId,
    async (e) => {
      const b = await getTmdbTvBrief(e.sourceId);
      return {
        title: b?.title ?? `#${e.sourceId}`,
        posterUrl: tmdbImage(b?.posterPath, "w342"),
        year: b?.year ?? null,
      };
    },
    0,
  );
  if (chronological.length < 2) return null;
  return { franchiseName: curated.name, orders: { chronological } };
}

// --- Anime ---------------------------------------------------------------

// Brief pacing keeps sequential AniList lookups friendly to its rate limit
// (details are cached 24h after first resolution).
const ANIME_DETAIL_DELAY_MS = 300;
// Recaps / alt-versions slot right after their parent rather than by their own year.
const ADJACENT_RELATIONS = new Set(["Summary", "Full story", "Alternative version"]);

async function getAnimeWatchOrder(originId: string): Promise<WatchOrderResult | null> {
  const origin = Number.parseInt(originId, 10);
  if (!Number.isFinite(origin)) return null;

  // Prefer a hand-curated order (verified MAL ids in the recommended sequence)
  // over the Jikan relations graph, which is noisy for movie/recap-heavy
  // franchises. The curated list is already in watch order — entry details come
  // from the pre-resolved data file (instant), with a paced live Jikan fallback
  // for any id not yet generated into it.
  const curated = findCuratedFranchise("anilist", "anime", originId);
  if (curated) {
    const entries = await resolveCuratedEntries(
      curated.chronological,
      originId,
      async (e) => {
        const detail = await getJikanAnimeById(Number(e.sourceId));
        return {
          title: detail ? jikanTitle(detail) : `MAL #${e.sourceId}`,
          posterUrl: detail ? jikanPoster(detail) : null,
          year: detail?.year ?? null,
        };
      },
      ANIME_DETAIL_DELAY_MS,
    );
    if (entries.length < 2) return null;
    return { franchiseName: curated.name, orders: { story: entries } };
  }

  const nodes = await traverseAnimeFranchise(origin);
  if (nodes.length < 2) return null;

  // Sequential detail fetches respect Jikan's rate limit (cached 24h after).
  const entries: WatchOrderEntry[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!node) continue;
    const detail = await getJikanAnimeById(node.malId);
    if (i < nodes.length - 1) await sleep(ANIME_DETAIL_DELAY_MS);
    entries.push({
      source: "anilist",
      kind: "anime",
      sourceId: String(node.malId),
      title: detail ? jikanTitle(detail) : `MAL #${node.malId}`,
      posterUrl: detail ? jikanPoster(detail) : null,
      year: detail?.year ?? null,
      isCurrent: node.malId === origin,
      relationLabel: node.relationToParent,
    });
  }

  const story = orderAnimeFranchise(nodes, entries);
  const franchiseName = story[0]?.title ?? entries[0]?.title ?? "";
  return { franchiseName, orders: { story } };
}

function orderAnimeFranchise(
  nodes: FranchiseNode[],
  entries: WatchOrderEntry[],
): WatchOrderEntry[] {
  const nodeByMal = new Map(nodes.map((n) => [n.malId, n]));
  const yearByMal = new Map(entries.map((e) => [Number(e.sourceId), e.year]));

  const sortKey = (mal: number): [number, number] => {
    const node = nodeByMal.get(mal);
    const ownYear = yearByMal.get(mal) ?? 9999;
    if (
      node?.parentMalId != null &&
      node.relationToParent &&
      ADJACENT_RELATIONS.has(node.relationToParent)
    ) {
      return [yearByMal.get(node.parentMalId) ?? ownYear, 1];
    }
    return [ownYear, 0];
  };

  return [...entries].sort((a, b) => {
    const ka = sortKey(Number(a.sourceId));
    const kb = sortKey(Number(b.sourceId));
    if (ka[0] !== kb[0]) return ka[0] - kb[0];
    if (ka[1] !== kb[1]) return ka[1] - kb[1];
    return Number(a.sourceId) - Number(b.sourceId);
  });
}

// --- Owned-entry → /library/[uuid] map -----------------------------------

/**
 * Maps the franchise entries the user already owns to their media_items id, so
 * owned rows link straight to the detail view. Keyed by `libraryItemKey`.
 */
export async function getOwnedMediaItemIds(
  entries: WatchOrderEntry[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (entries.length === 0) return out;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return out;

  const uniqueIds = [...new Set(entries.map((e) => e.sourceId))];
  const uniqueSources = [...new Set(entries.map((e) => e.source))];
  const uniqueKinds = [...new Set(entries.map((e) => e.kind))];

  const { data } = await supabase
    .from("media_items")
    .select("id, source, source_id, kind")
    .eq("user_id", user.id)
    .in("source", uniqueSources)
    .in("kind", uniqueKinds)
    .in("source_id", uniqueIds);

  const wantedKeys = new Set(
    entries.map((e) => libraryItemKey({ source: e.source, sourceId: e.sourceId, kind: e.kind })),
  );
  for (const row of data ?? []) {
    const key = libraryItemKey({ source: row.source, sourceId: row.source_id, kind: row.kind });
    if (wantedKeys.has(key)) {
      out.set(key, row.id);
    }
  }
  return out;
}
