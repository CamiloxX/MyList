import { cleanAnilistDescription } from "@/lib/anilist/transform";
import { tmdbImage } from "@/lib/tmdb/images";
import type { AnilistMediaCreditsNode, TmdbMovieWithCredits, TmdbTvWithCredits } from "./schemas";
import type { CastMember, CreditChip, FilmographyWork, LibraryStatus, TitleCredits } from "./types";

const MAX_CREATORS = 3;
const MAX_STUDIOS = 3;
const MAX_CAST = 14;

/**
 * Normalizes a TMDB movie + credits payload into clickable director chips,
 * production studio chips, and ordered main cast cards.
 */
export function normalizeTmdbMovieCredits(movie: TmdbMovieWithCredits): TitleCredits {
  const crew = movie.credits?.crew ?? [];
  const rawCast = movie.credits?.cast ?? [];

  const creators: CreditChip[] = [];
  const seenCreators = new Set<number>();
  for (const member of crew) {
    if (member.job !== "Director" || seenCreators.has(member.id)) continue;
    seenCreators.add(member.id);
    creators.push({
      id: String(member.id),
      name: member.name,
      roleLabel: "Director",
      entityKind: "person",
      href: `/credits/tmdb/person/${member.id}`,
    });
    if (creators.length >= MAX_CREATORS) break;
  }

  const studios: CreditChip[] = [];
  const seenStudioNames = new Set<string>();
  for (const company of movie.production_companies) {
    const key = company.name.trim().toLowerCase();
    if (!key || seenStudioNames.has(key)) continue;
    seenStudioNames.add(key);
    studios.push({
      id: String(company.id),
      name: company.name,
      entityKind: "company",
      href: `/credits/tmdb/company/${company.id}`,
    });
    if (studios.length >= MAX_STUDIOS) break;
  }

  const cast: CastMember[] = [];
  const seenCast = new Set<number>();
  const sortedCast = [...rawCast].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  for (const person of sortedCast) {
    if (seenCast.has(person.id)) continue;
    seenCast.add(person.id);
    const charName = person.character?.trim() || null;
    cast.push({
      key: `tmdb-cast-${person.id}`,
      id: String(person.id),
      name: person.name,
      character: charName,
      imageUrl: tmdbImage(person.profile_path, "w185"),
      href: `/credits/tmdb/person/${person.id}`,
    });
    if (cast.length >= MAX_CAST) break;
  }

  return { source: "tmdb", creators, studios, cast };
}

/**
 * Normalizes a TMDB series + aggregate_credits payload into clickable creators,
 * deduplicated networks/studios, and series-regular cast cards.
 */
export function normalizeTmdbTvCredits(tv: TmdbTvWithCredits): TitleCredits {
  const creators: CreditChip[] = [];
  const seenCreators = new Set<number>();

  for (const creator of tv.created_by) {
    if (seenCreators.has(creator.id)) continue;
    seenCreators.add(creator.id);
    creators.push({
      id: String(creator.id),
      name: creator.name,
      entityKind: "person",
      href: `/credits/tmdb/person/${creator.id}`,
    });
    if (creators.length >= MAX_CREATORS) break;
  }

  if (creators.length === 0) {
    for (const member of tv.credits?.crew ?? []) {
      if (member.job !== "Director" && member.job !== "Executive Producer") continue;
      if (seenCreators.has(member.id)) continue;
      seenCreators.add(member.id);
      creators.push({
        id: String(member.id),
        name: member.name,
        roleLabel: member.job,
        entityKind: "person",
        href: `/credits/tmdb/person/${member.id}`,
      });
      if (creators.length >= 2) break;
    }
  }

  const studios: CreditChip[] = [];
  const seenStudioNames = new Set<string>();

  let networkCount = 0;
  for (const network of tv.networks) {
    const key = network.name.trim().toLowerCase();
    if (!key || seenStudioNames.has(key)) continue;
    seenStudioNames.add(key);
    studios.push({
      id: String(network.id),
      name: network.name,
      entityKind: "network",
      href: `/credits/tmdb/network/${network.id}`,
    });
    networkCount += 1;
    if (networkCount >= 2) break;
  }

  let companyCount = 0;
  for (const company of tv.production_companies) {
    const key = company.name.trim().toLowerCase();
    if (!key || seenStudioNames.has(key)) continue;
    seenStudioNames.add(key);
    studios.push({
      id: String(company.id),
      name: company.name,
      entityKind: "company",
      href: `/credits/tmdb/company/${company.id}`,
    });
    companyCount += 1;
    if (companyCount >= 2 || studios.length >= MAX_STUDIOS) break;
  }

  const cast: CastMember[] = [];
  const seenCast = new Set<number>();
  const aggCast = tv.aggregate_credits?.cast ?? [];

  if (aggCast.length > 0) {
    const sorted = [...aggCast].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    for (const person of sorted) {
      if (seenCast.has(person.id)) continue;
      seenCast.add(person.id);
      const roleText = person.roles.find((r) => r.character?.trim())?.character?.trim() || null;
      cast.push({
        key: `tmdb-tv-cast-${person.id}`,
        id: String(person.id),
        name: person.name,
        character: roleText,
        imageUrl: tmdbImage(person.profile_path, "w185"),
        href: `/credits/tmdb/person/${person.id}`,
      });
      if (cast.length >= MAX_CAST) break;
    }
  } else {
    const sorted = [...(tv.credits?.cast ?? [])].sort(
      (a, b) => (a.order ?? 999) - (b.order ?? 999),
    );
    for (const person of sorted) {
      if (seenCast.has(person.id)) continue;
      seenCast.add(person.id);
      cast.push({
        key: `tmdb-tv-cast-${person.id}`,
        id: String(person.id),
        name: person.name,
        character: person.character?.trim() || null,
        imageUrl: tmdbImage(person.profile_path, "w185"),
        href: `/credits/tmdb/person/${person.id}`,
      });
      if (cast.length >= MAX_CAST) break;
    }
  }

  return { source: "tmdb", creators, studios, cast };
}

function staffRolePriority(role: string): number {
  const trimmed = role.trim();
  if (/^(chief )?director$/i.test(trimmed)) return 0;
  if (/^original (creator|story)$/i.test(trimmed)) return 1;
  if (/\bdirector\b/i.test(trimmed)) return 2;
  if (/series composition/i.test(trimmed)) return 3;
  return 99;
}

/**
 * Normalizes an AniList Media node with studios, key staff, and Japanese
 * voice actors into clickable chips and seiyuu/character cards.
 */
export function normalizeAnilistTitleCredits(media: AnilistMediaCreditsNode): TitleCredits {
  const staffEdges = media.staff?.edges ?? [];
  const rankedStaff = staffEdges
    .map((edge) => {
      const role = edge.role?.trim() ?? "";
      const id = edge.node?.id;
      const name = edge.node?.name?.full?.trim();
      const priority = staffRolePriority(role);
      return id && name && priority < 99 ? { id, name, role, priority } : null;
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => a.priority - b.priority);

  const creators: CreditChip[] = [];
  const seenStaff = new Set<number>();
  for (const item of rankedStaff) {
    if (seenStaff.has(item.id)) continue;
    seenStaff.add(item.id);
    creators.push({
      id: String(item.id),
      name: item.name,
      roleLabel: item.role,
      entityKind: "person",
      href: `/credits/anilist/person/${item.id}`,
    });
    if (creators.length >= MAX_CREATORS) break;
  }

  const studios: CreditChip[] = [];
  const seenStudios = new Set<number>();
  for (const studio of media.studios?.nodes ?? []) {
    if (seenStudios.has(studio.id)) continue;
    seenStudios.add(studio.id);
    studios.push({
      id: String(studio.id),
      name: studio.name,
      entityKind: "studio",
      href: `/credits/anilist/studio/${studio.id}`,
    });
    if (studios.length >= MAX_STUDIOS) break;
  }

  const cast: CastMember[] = [];
  const seenCastKeys = new Set<string>();
  for (const edge of media.characters?.edges ?? []) {
    const charName = edge.node?.name?.full?.trim() || null;
    const charImg = edge.node?.image?.medium ?? null;
    const va = edge.voiceActors[0];
    const vaName = va?.name?.full?.trim() || null;

    if (va && vaName) {
      const dedupeKey = `va-${va.id}-${edge.node?.id ?? 0}`;
      if (seenCastKeys.has(dedupeKey)) continue;
      seenCastKeys.add(dedupeKey);
      cast.push({
        key: dedupeKey,
        id: String(va.id),
        name: vaName,
        character: charName,
        imageUrl: va.image?.medium ?? charImg,
        href: `/credits/anilist/person/${va.id}`,
      });
    } else if (charName && edge.node) {
      const dedupeKey = `char-${edge.node.id}`;
      if (seenCastKeys.has(dedupeKey)) continue;
      seenCastKeys.add(dedupeKey);
      cast.push({
        key: dedupeKey,
        id: String(edge.node.id),
        name: charName,
        character: null,
        imageUrl: charImg,
        href: null,
      });
    }

    if (cast.length >= MAX_CAST) break;
  }

  return { source: "anilist", creators, studios, cast };
}

export type MinimalLibraryRow = {
  id: string;
  source: string;
  source_id: string;
  kind: string;
  status: LibraryStatus;
};

/**
 * Cross-references normalized works against the user's Supabase library rows,
 * computing watched / in-library counters and deep links to either `/library/[id]`
 * or `/library/title/[source]/[kind]/[sourceId]`.
 */
export function attachLibraryMatchesToWorks(
  works: ReadonlyArray<FilmographyWork>,
  libraryRows: ReadonlyArray<MinimalLibraryRow>,
): {
  works: FilmographyWork[];
  watchedCount: number;
  inLibraryCount: number;
} {
  const byKey = new Map<string, { id: string; status: LibraryStatus }>();
  for (const row of libraryRows) {
    byKey.set(`${row.source}:${row.kind}:${row.source_id}`, {
      id: row.id,
      status: row.status,
    });
  }

  let watchedCount = 0;
  let inLibraryCount = 0;

  const enriched = works.map((work) => {
    const primaryKey = `${work.source}:${work.kind}:${work.sourceId}`;
    const altKey =
      work.source === "anilist" && work.altAnilistId ? `anilist:anime:${work.altAnilistId}` : null;
    const match = byKey.get(primaryKey) ?? (altKey ? byKey.get(altKey) : undefined) ?? null;

    if (match) {
      inLibraryCount += 1;
      if (match.status === "watched") {
        watchedCount += 1;
      }
    }

    return {
      ...work,
      libraryItem: match,
      href: match
        ? `/library/${match.id}`
        : `/library/title/${work.source}/${work.kind}/${work.sourceId}`,
    };
  });

  return { works: enriched, watchedCount, inLibraryCount };
}

/**
 * Selects up to `limit` works sorted by descending popularity while ensuring
 * titles already saved in the user's library are preserved even when ranked
 * below `limit` globally.
 */
export function selectTopWorksPreservingLibrary(
  allWorks: ReadonlyArray<FilmographyWork>,
  libraryRows: ReadonlyArray<MinimalLibraryRow>,
  limit = 48,
): {
  works: FilmographyWork[];
  watchedCount: number;
  inLibraryCount: number;
} {
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 48;
  if (safeLimit === 0) {
    return { works: [], watchedCount: 0, inLibraryCount: 0 };
  }

  const sortedAll = [...allWorks].sort((a, b) => b.popularityWeight - a.popularityWeight);
  const full = attachLibraryMatchesToWorks(sortedAll, libraryRows);
  if (full.works.length <= safeLimit) return full;

  const inLib: FilmographyWork[] = [];
  const unseen: FilmographyWork[] = [];
  for (const work of full.works) {
    if (work.libraryItem !== null) {
      inLib.push(work);
    } else {
      unseen.push(work);
    }
  }

  const keptInLib = inLib.slice(0, safeLimit);
  const fillCount = Math.max(0, safeLimit - keptInLib.length);
  const selected = [...keptInLib, ...unseen.slice(0, fillCount)].sort(
    (a, b) => b.popularityWeight - a.popularityWeight,
  );

  let watchedCount = 0;
  let inLibraryCount = 0;
  for (const work of selected) {
    if (work.libraryItem) {
      inLibraryCount += 1;
      if (work.libraryItem.status === "watched") {
        watchedCount += 1;
      }
    }
  }

  return { works: selected, watchedCount, inLibraryCount };
}

/**
 * Strips AniList markdown links `[label](url)` and emphasis (`__` / `**`)
 * on top of `cleanAnilistDescription` so staff bios read cleanly in plain UI copy.
 */
export function cleanAnilistBio(raw: string | null | undefined): string | null {
  const htmlCleaned = cleanAnilistDescription(raw);
  if (!htmlCleaned) return null;
  const cleaned = htmlCleaned
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}
