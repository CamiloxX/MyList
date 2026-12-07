import "server-only";

import { anilistQuery } from "./client";

// Anime rows store the MAL id (or AniList id when idMal is absent). Querying
// both `idMal` and `id` via Page avoids HTTP 404 when a title lacks an entry.
const BANNER_QUERY = `
  query ($id: Int) {
    byMal: Page(page: 1, perPage: 1) {
      media(idMal: $id, type: ANIME) { bannerImage }
    }
    byAl: Page(page: 1, perPage: 1) {
      media(id: $id, type: ANIME) { bannerImage }
    }
  }
`;

type BannerQueryResult = {
  byMal?: { media?: Array<{ bannerImage?: string | null }> | null } | null;
  byAl?: { media?: Array<{ bannerImage?: string | null }> | null } | null;
};

/**
 * Wide hero banner for an anime from AniList, keyed by its MAL or AniList id.
 * Returns a full image URL or null (no banner / no AniList entry / failure) —
 * callers then fall back to the blurred poster. Cached 24h.
 */
export async function getAnilistBanner(malId: string): Promise<string | null> {
  const id = Number.parseInt(malId, 10);
  if (!Number.isFinite(id) || id <= 0) return null;

  try {
    const data = await anilistQuery<BannerQueryResult>(BANNER_QUERY, { id }, { revalidate: 86400 });
    const banner =
      data.byMal?.media?.[0]?.bannerImage ?? data.byAl?.media?.[0]?.bannerImage ?? null;
    return typeof banner === "string" && banner.length > 0 ? banner : null;
  } catch (error) {
    console.warn("[anilist-banner] failed:", error);
    return null;
  }
}
