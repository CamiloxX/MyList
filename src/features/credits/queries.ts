import "server-only";

import { cache } from "react";
import { anilistQuery } from "@/lib/anilist/client";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { tmdbFetch } from "@/lib/tmdb/client";
import { tmdbImage } from "@/lib/tmdb/images";
import { tmdbDiscoverMovieResponseSchema, tmdbDiscoverTvResponseSchema } from "@/lib/tmdb/schemas";
import {
  anilistDualCreditsResponseSchema,
  anilistStaffDetailResponseSchema,
  anilistStudioDetailResponseSchema,
  tmdbCompanyOrNetworkSchema,
  tmdbMovieWithCreditsSchema,
  tmdbPersonDetailSchema,
  tmdbTvWithCreditsSchema,
} from "./schemas";
import {
  cleanAnilistBio,
  type MinimalLibraryRow,
  normalizeAnilistTitleCredits,
  normalizeTmdbMovieCredits,
  normalizeTmdbTvCredits,
  selectTopWorksPreservingLibrary,
} from "./transform";
import type {
  CreditEntityDetail,
  CreditEntityKind,
  CreditSource,
  FilmographyWork,
  LibraryStatus,
  TitleCredits,
} from "./types";

const ANILIST_TITLE_CREDITS_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) {
        id
        studios(isMain: true) {
          nodes { id name }
        }
        staff(perPage: 10, sort: [RELEVANCE, ID]) {
          edges {
            role
            node {
              id
              name { full }
              image { medium }
            }
          }
        }
        characters(perPage: 14, sort: [ROLE, RELEVANCE, ID]) {
          edges {
            role
            node {
              id
              name { full }
              image { medium }
            }
            voiceActors(language: JAPANESE, sort: [RELEVANCE, ID]) {
              id
              name { full }
              image { medium }
            }
          }
        }
      }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) {
        id
        studios(isMain: true) {
          nodes { id name }
        }
        staff(perPage: 10, sort: [RELEVANCE, ID]) {
          edges {
            role
            node {
              id
              name { full }
              image { medium }
            }
          }
        }
        characters(perPage: 14, sort: [ROLE, RELEVANCE, ID]) {
          edges {
            role
            node {
              id
              name { full }
              image { medium }
            }
            voiceActors(language: JAPANESE, sort: [RELEVANCE, ID]) {
              id
              name { full }
              image { medium }
            }
          }
        }
      }
    }
  }
`;

const ANILIST_STAFF_DETAIL_QUERY = `
  query ($id: Int) {
    Staff(id: $id) {
      id
      name { full native }
      description(asHtml: false)
      primaryOccupations
      image { large medium }
      characterMedia(page: 1, perPage: 25, sort: [POPULARITY_DESC]) {
        edges {
          characters {
            name { full }
          }
          node {
            id
            idMal
            type
            isAdult
            popularity
            averageScore
            title { romaji english }
            startDate { year }
            coverImage { large }
          }
        }
      }
      staffMedia(page: 1, perPage: 25, sort: [POPULARITY_DESC], type: ANIME) {
        edges {
          staffRole
          node {
            id
            idMal
            type
            isAdult
            popularity
            averageScore
            title { romaji english }
            startDate { year }
            coverImage { large }
          }
        }
      }
    }
  }
`;

const ANILIST_STUDIO_DETAIL_QUERY = `
  query ($id: Int) {
    Studio(id: $id) {
      id
      name
      isAnimationStudio
      media(page: 1, perPage: 36, isMain: true, sort: [POPULARITY_DESC]) {
        nodes {
          id
          idMal
          type
          isAdult
          popularity
          averageScore
          title { romaji english }
          startDate { year }
          coverImage { large }
        }
      }
    }
  }
`;

function yearFromDate(raw: string | null | undefined): number | null {
  if (!raw || raw.length < 4) return null;
  const year = Number.parseInt(raw.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

function formatScore(raw: number | null | undefined): string | null {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw.toFixed(1) : null;
}

function cleanTmdbBio(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

/**
 * Fetches creators/directors, studios/networks, and main cast/seiyuus for one
 * TMDB movie/TV show or AniList anime. Cached for 24h; returns null on failure
 * or when no credit items exist so detail pages render cleanly without it.
 */
const loadTitleCredits = cache(
  async (source: string, kind: string, sourceId: string): Promise<TitleCredits | null> => {
    if (!/^\d+$/.test(sourceId)) return null;
    const idNum = Number.parseInt(sourceId, 10);
    if (!Number.isFinite(idNum) || idNum <= 0) return null;

    try {
      let result: TitleCredits | null = null;

      if (source === "tmdb" && kind === "movie") {
        const raw = await tmdbFetch<unknown>(`/movie/${idNum}`, {
          query: { append_to_response: "credits" },
          revalidate: 86400,
        });
        const parsed = tmdbMovieWithCreditsSchema.safeParse(raw);
        if (parsed.success) {
          result = normalizeTmdbMovieCredits(parsed.data);
        }
      } else if (source === "tmdb" && kind === "tv") {
        const raw = await tmdbFetch<unknown>(`/tv/${idNum}`, {
          query: { append_to_response: "aggregate_credits,credits" },
          revalidate: 86400,
        });
        const parsed = tmdbTvWithCreditsSchema.safeParse(raw);
        if (parsed.success) {
          result = normalizeTmdbTvCredits(parsed.data);
        }
      } else if (source === "anilist" && kind === "anime") {
        const raw = await anilistQuery<unknown>(
          ANILIST_TITLE_CREDITS_QUERY,
          { id: idNum },
          { revalidate: 86400 },
        );
        const parsed = anilistDualCreditsResponseSchema.safeParse(raw);
        const node = parsed.success
          ? (parsed.data.byMal?.media[0] ?? parsed.data.byAl?.media[0] ?? null)
          : null;
        if (node) {
          result = normalizeAnilistTitleCredits(node);
        }
      }

      if (!result) return null;
      if (result.creators.length === 0 && result.studios.length === 0 && result.cast.length === 0) {
        return null;
      }
      return result;
    } catch (error) {
      console.warn("[credits] failed loading title credits:", error);
      return null;
    }
  },
);

export async function getTitleCredits(
  source: string,
  kind: string,
  sourceId: string,
): Promise<TitleCredits | null> {
  return loadTitleCredits(source, kind, sourceId);
}

async function fetchUserLibraryRows(): Promise<MinimalLibraryRow[]> {
  try {
    const supabase = await createClient();
    type RawRow = { id: string; source: string; source_id: string; kind: string; status: string };
    const rows = await fetchAllRows<RawRow>(
      (from, to) =>
        supabase
          .from("media_items")
          .select("id, source, source_id, kind, status")
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: RawRow[] | null;
          error: { message: string } | null;
        }>,
    );
    return rows.map((row) => ({
      id: row.id,
      source: row.source,
      source_id: row.source_id,
      kind: row.kind,
      status: row.status as LibraryStatus,
    }));
  } catch {
    return [];
  }
}

async function loadTmdbPersonDetail(entityId: string): Promise<CreditEntityDetail | null> {
  if (!/^\d+$/.test(entityId)) return null;
  const numericId = Number.parseInt(entityId, 10);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;

  const [raw, libraryRows] = await Promise.all([
    tmdbFetch<unknown>(`/person/${numericId}`, {
      query: { append_to_response: "combined_credits" },
      revalidate: 86400,
    }),
    fetchUserLibraryRows(),
  ]);
  const parsed = tmdbPersonDetailSchema.safeParse(raw);
  if (!parsed.success) return null;

  const p = parsed.data;
  const byWorkKey = new Map<
    string,
    FilmographyWork & { roles: string[]; isSelfCameo: boolean; voteCount: number }
  >();

  const registerWork = (
    item: NonNullable<typeof p.combined_credits>["cast"][number],
    roleText: string | null,
    isSelfCameo: boolean,
  ) => {
    if (item.media_type !== "movie" && item.media_type !== "tv") return;
    const title = (item.title ?? item.name)?.trim();
    if (!title) return;
    const key = `tmdb:${item.media_type}:${item.id}`;
    const voteCount =
      typeof item.vote_count === "number" && Number.isFinite(item.vote_count) ? item.vote_count : 0;
    const popularity =
      typeof item.popularity === "number" && Number.isFinite(item.popularity) ? item.popularity : 0;
    const popularityWeight = voteCount * 0.7 + popularity * 10;

    const existing = byWorkKey.get(key);
    if (existing) {
      if (roleText && !existing.roles.includes(roleText)) {
        existing.roles.push(roleText);
        existing.role = existing.roles.slice(0, 2).join(" · ");
      }
      if (!isSelfCameo) {
        existing.isSelfCameo = false;
      }
      return;
    }

    const roles = roleText ? [roleText] : [];
    byWorkKey.set(key, {
      key,
      source: "tmdb",
      kind: item.media_type,
      sourceId: String(item.id),
      title,
      year: yearFromDate(item.release_date ?? item.first_air_date),
      posterUrl: tmdbImage(item.poster_path, "w342"),
      role: roles[0] ?? null,
      score: formatScore(item.vote_average),
      popularityWeight,
      libraryItem: null,
      href: `/library/title/tmdb/${item.media_type}/${item.id}`,
      roles,
      isSelfCameo,
      voteCount,
    });
  };

  for (const c of p.combined_credits?.cast ?? []) {
    const roleText = c.character?.trim() || null;
    const isSelf = roleText !== null && /^self\b/i.test(roleText) && (c.vote_count ?? 0) < 50;
    registerWork(c, roleText, isSelf);
  }

  for (const c of p.combined_credits?.crew ?? []) {
    const roleText = c.job?.trim() || null;
    registerWork(c, roleText, false);
  }

  const allWorks = [...byWorkKey.values()];
  const scriptedWorks = allWorks.filter((w) => !w.isSelfCameo);
  const pool = scriptedWorks.length >= 6 ? scriptedWorks : allWorks;
  const candidates = pool.map(
    ({ roles: _roles, isSelfCameo: _self, voteCount: _votes, ...work }): FilmographyWork => work,
  );

  const { works, watchedCount, inLibraryCount } = selectTopWorksPreservingLibrary(
    candidates,
    libraryRows,
    48,
  );

  const subtitleParts = [p.known_for_department?.trim(), p.place_of_birth?.trim()].filter(
    (part): part is string => Boolean(part),
  );

  return {
    source: "tmdb",
    entityKind: "person",
    entityId: String(p.id),
    name: p.name,
    nativeName: null,
    subtitle: subtitleParts.length > 0 ? subtitleParts.join(" · ") : null,
    description: cleanTmdbBio(p.biography),
    imageUrl: tmdbImage(p.profile_path, "w342"),
    isLogoImage: false,
    works,
    watchedCount,
    inLibraryCount,
  };
}

async function loadTmdbCompanyOrNetworkDetail(
  entityKind: "company" | "network",
  entityId: string,
): Promise<CreditEntityDetail | null> {
  if (!/^\d+$/.test(entityId)) return null;
  const numericId = Number.parseInt(entityId, 10);
  if (!Number.isFinite(numericId) || numericId <= 0) return null;

  const filterQuery =
    entityKind === "company" ? { with_companies: numericId } : { with_networks: numericId };

  const [metaRaw, moviesRaw, tvRaw, libraryRows] = await Promise.all([
    tmdbFetch<unknown>(`/${entityKind}/${numericId}`, { revalidate: 86400 }),
    entityKind === "company"
      ? tmdbFetch<unknown>("/discover/movie", {
          query: { include_adult: "false", sort_by: "popularity.desc", ...filterQuery },
          revalidate: 86400,
        }).catch(() => null)
      : Promise.resolve(null),
    tmdbFetch<unknown>("/discover/tv", {
      query: { include_adult: "false", sort_by: "popularity.desc", ...filterQuery },
      revalidate: 86400,
    }).catch(() => null),
    fetchUserLibraryRows(),
  ]);

  const parsedMeta = tmdbCompanyOrNetworkSchema.safeParse(metaRaw);
  if (!parsedMeta.success) return null;

  const parsedMovies = moviesRaw ? tmdbDiscoverMovieResponseSchema.safeParse(moviesRaw) : null;
  const parsedTv = tvRaw ? tmdbDiscoverTvResponseSchema.safeParse(tvRaw) : null;

  const combined: FilmographyWork[] = [];
  for (const m of parsedMovies?.success ? parsedMovies.data.results : []) {
    combined.push({
      key: `tmdb:movie:${m.id}`,
      source: "tmdb",
      kind: "movie",
      sourceId: String(m.id),
      title: m.title,
      year: yearFromDate(m.release_date),
      posterUrl: tmdbImage(m.poster_path, "w342"),
      role: null,
      score: formatScore(m.vote_average),
      popularityWeight: m.popularity ?? 0,
      libraryItem: null,
      href: `/library/title/tmdb/movie/${m.id}`,
    });
  }
  for (const t of parsedTv?.success ? parsedTv.data.results : []) {
    combined.push({
      key: `tmdb:tv:${t.id}`,
      source: "tmdb",
      kind: "tv",
      sourceId: String(t.id),
      title: t.name,
      year: yearFromDate(t.first_air_date),
      posterUrl: tmdbImage(t.poster_path, "w342"),
      role: null,
      score: formatScore(t.vote_average),
      popularityWeight: t.popularity ?? 0,
      libraryItem: null,
      href: `/library/title/tmdb/tv/${t.id}`,
    });
  }

  const { works, watchedCount, inLibraryCount } = selectTopWorksPreservingLibrary(
    combined,
    libraryRows,
    48,
  );

  const meta = parsedMeta.data;
  const subtitleParts = [meta.headquarters?.trim(), meta.origin_country?.trim()].filter(
    (part): part is string => Boolean(part),
  );

  return {
    source: "tmdb",
    entityKind,
    entityId: String(meta.id),
    name: meta.name,
    nativeName: null,
    subtitle: subtitleParts.length > 0 ? subtitleParts.join(" · ") : null,
    description: cleanTmdbBio(meta.description),
    imageUrl: tmdbImage(meta.logo_path, "w342"),
    isLogoImage: Boolean(meta.logo_path),
    works,
    watchedCount,
    inLibraryCount,
  };
}

async function loadAnilistPersonDetail(entityId: string): Promise<CreditEntityDetail | null> {
  if (!/^\d+$/.test(entityId)) return null;
  const idNum = Number.parseInt(entityId, 10);
  if (!Number.isFinite(idNum) || idNum <= 0) return null;

  const [raw, libraryRows] = await Promise.all([
    anilistQuery<unknown>(ANILIST_STAFF_DETAIL_QUERY, { id: idNum }, { revalidate: 86400 }),
    fetchUserLibraryRows(),
  ]);
  const parsed = anilistStaffDetailResponseSchema.safeParse(raw);
  const staff = parsed.success ? parsed.data.Staff : null;
  if (!staff) return null;

  const byKey = new Map<number, FilmographyWork & { roles: string[] }>();

  const registerNode = (
    node: {
      id: number;
      idMal?: number | null;
      type?: string | null;
      isAdult?: boolean | null;
      popularity?: number | null;
      averageScore?: number | null;
      title?: { romaji?: string | null; english?: string | null } | null;
      startDate?: { year?: number | null } | null;
      coverImage?: { large?: string | null } | null;
    },
    roleText: string | null,
  ) => {
    if (node.isAdult || node.type !== "ANIME") return;
    const title = (node.title?.english ?? node.title?.romaji)?.trim();
    if (!title) return;
    const sourceId = String(node.idMal ?? node.id);

    const existing = byKey.get(node.id);
    if (existing) {
      if (roleText && !existing.roles.includes(roleText)) {
        existing.roles.push(roleText);
        existing.role = existing.roles.slice(0, 2).join(" · ");
      }
      return;
    }

    const roles = roleText ? [roleText] : [];
    byKey.set(node.id, {
      key: `anilist:anime:${sourceId}`,
      source: "anilist",
      kind: "anime",
      sourceId,
      altAnilistId: node.idMal ? String(node.id) : null,
      title,
      year: node.startDate?.year ?? null,
      posterUrl: node.coverImage?.large ?? null,
      role: roles[0] ?? null,
      score:
        typeof node.averageScore === "number" && node.averageScore > 0
          ? (node.averageScore / 10).toFixed(1)
          : null,
      popularityWeight: node.popularity ?? 0,
      libraryItem: null,
      href: `/library/title/anilist/anime/${sourceId}`,
      roles,
    });
  };

  for (const edge of staff.characterMedia?.edges ?? []) {
    if (!edge.node) continue;
    const charName = edge.characters?.[0]?.name?.full?.trim() || null;
    registerNode(edge.node, charName);
  }

  for (const edge of staff.staffMedia?.edges ?? []) {
    if (!edge.node) continue;
    const roleText = edge.staffRole?.trim() || null;
    registerNode(edge.node, roleText);
  }

  const candidates = [...byKey.values()].map(({ roles: _roles, ...work }): FilmographyWork => work);
  const { works, watchedCount, inLibraryCount } = selectTopWorksPreservingLibrary(
    candidates,
    libraryRows,
    48,
  );

  const displayName = staff.name?.full?.trim() || `#${staff.id}`;
  const occupations = (staff.primaryOccupations ?? []).filter((o) => o.trim().length > 0);

  return {
    source: "anilist",
    entityKind: "person",
    entityId: String(staff.id),
    name: displayName,
    nativeName: staff.name?.native?.trim() || null,
    subtitle: occupations.length > 0 ? occupations.slice(0, 3).join(" · ") : null,
    description: cleanAnilistBio(staff.description),
    imageUrl: staff.image?.large ?? staff.image?.medium ?? null,
    isLogoImage: false,
    works,
    watchedCount,
    inLibraryCount,
  };
}

async function loadAnilistStudioDetail(entityId: string): Promise<CreditEntityDetail | null> {
  if (!/^\d+$/.test(entityId)) return null;
  const idNum = Number.parseInt(entityId, 10);
  if (!Number.isFinite(idNum) || idNum <= 0) return null;

  const [raw, libraryRows] = await Promise.all([
    anilistQuery<unknown>(ANILIST_STUDIO_DETAIL_QUERY, { id: idNum }, { revalidate: 86400 }),
    fetchUserLibraryRows(),
  ]);
  const parsed = anilistStudioDetailResponseSchema.safeParse(raw);
  const studio = parsed.success ? parsed.data.Studio : null;
  if (!studio) return null;

  const seenIds = new Set<string>();
  const collected: FilmographyWork[] = [];

  for (const node of studio.media?.nodes ?? []) {
    if (node.isAdult || node.type !== "ANIME") continue;
    const title = (node.title?.english ?? node.title?.romaji)?.trim();
    if (!title) continue;
    const sourceId = String(node.idMal ?? node.id);
    if (seenIds.has(sourceId)) continue;
    seenIds.add(sourceId);

    collected.push({
      key: `anilist:anime:${sourceId}`,
      source: "anilist",
      kind: "anime",
      sourceId,
      altAnilistId: node.idMal ? String(node.id) : null,
      title,
      year: node.startDate?.year ?? null,
      posterUrl: node.coverImage?.large ?? null,
      role: null,
      score:
        typeof node.averageScore === "number" && node.averageScore > 0
          ? (node.averageScore / 10).toFixed(1)
          : null,
      popularityWeight: node.popularity ?? 0,
      libraryItem: null,
      href: `/library/title/anilist/anime/${sourceId}`,
    });
  }

  const { works, watchedCount, inLibraryCount } = selectTopWorksPreservingLibrary(
    collected,
    libraryRows,
    48,
  );

  return {
    source: "anilist",
    entityKind: "studio",
    entityId: String(studio.id),
    name: studio.name,
    nativeName: null,
    subtitle: null,
    description: null,
    imageUrl: null,
    isLogoImage: false,
    works,
    watchedCount,
    inLibraryCount,
  };
}

/**
 * Loads full profile/studio metadata + deduplicated filmography cross-referenced
 * against the signed-in user's library items.
 */
const loadCreditEntityDetail = cache(
  async (
    source: CreditSource,
    entityKind: CreditEntityKind,
    entityId: string,
  ): Promise<CreditEntityDetail | null> => {
    try {
      if (source === "tmdb" && entityKind === "person") {
        return await loadTmdbPersonDetail(entityId);
      }
      if (source === "tmdb" && (entityKind === "company" || entityKind === "network")) {
        return await loadTmdbCompanyOrNetworkDetail(entityKind, entityId);
      }
      if (source === "anilist" && entityKind === "person") {
        return await loadAnilistPersonDetail(entityId);
      }
      if (source === "anilist" && entityKind === "studio") {
        return await loadAnilistStudioDetail(entityId);
      }
      return null;
    } catch (error) {
      console.warn("[credits] failed loading entity detail:", error);
      return null;
    }
  },
);

export async function getCreditEntityDetail(
  source: CreditSource,
  entityKind: CreditEntityKind,
  entityId: string,
): Promise<CreditEntityDetail | null> {
  return loadCreditEntityDetail(source, entityKind, entityId);
}
