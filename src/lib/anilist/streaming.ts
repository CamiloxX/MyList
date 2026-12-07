import "server-only";

import { anilistQuery } from "./client";

// Anime rows store the MAL id (or AniList id when idMal is absent); query both
// `idMal` and `id` via Page. `externalLinks` carries streaming sites with a
// brand `icon` (a small logo) and a deep link.
const STREAMING_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) {
        externalLinks { site url type icon }
      }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) {
        externalLinks { site url type icon }
      }
    }
  }
`;

type StreamingLink = {
  site?: string | null;
  url?: string | null;
  type?: string | null;
  icon?: string | null;
};

type StreamingQueryResult = {
  byMal?: { media?: Array<{ externalLinks?: StreamingLink[] | null }> | null } | null;
  byAl?: { media?: Array<{ externalLinks?: StreamingLink[] | null }> | null } | null;
};

export type AnimeStreamingProvider = {
  /** Provider/site name (e.g. "Crunchyroll"). */
  name: string;
  /** Deep link to the title on that provider. */
  url: string;
  /** AniList-hosted brand icon, or null when unavailable / off-CDN. */
  iconUrl: string | null;
};

/** Accept any https icon URL (the row renders them with a plain <img>, so no
 *  per-host allowlist is needed). Drops blanks and non-https values. */
function safeIcon(icon: string | null | undefined): string | null {
  if (typeof icon !== "string" || icon.length === 0) return null;
  try {
    return new URL(icon).protocol === "https:" ? icon : null;
  } catch {
    return null;
  }
}

/**
 * Streaming providers for an anime from AniList's `externalLinks` (filtered to
 * STREAMING), keyed by MAL or AniList id. Each carries the site name, a deep
 * link, and a brand icon URL when AniList has one. Returns an empty array on
 * any failure or when there are no streaming links. Cached 24h.
 */
export async function getAnilistStreamingProviders(
  malId: string,
): Promise<AnimeStreamingProvider[]> {
  const id = Number.parseInt(malId, 10);
  if (!Number.isFinite(id) || id <= 0) return [];

  try {
    const data = await anilistQuery<StreamingQueryResult>(
      STREAMING_QUERY,
      { id },
      { revalidate: 86400 },
    );
    const links =
      data.byMal?.media?.[0]?.externalLinks ?? data.byAl?.media?.[0]?.externalLinks ?? [];
    const seen = new Set<string>();
    const out: AnimeStreamingProvider[] = [];
    for (const link of links) {
      if (link?.type !== "STREAMING") continue;
      const name = typeof link.site === "string" ? link.site : "";
      const url = typeof link.url === "string" ? link.url : "";
      if (!name || !url || seen.has(name)) continue;
      seen.add(name);
      out.push({ name, url, iconUrl: safeIcon(link.icon) });
    }
    return out;
  } catch (error) {
    console.warn("[anilist-streaming] failed:", error);
    return [];
  }
}
