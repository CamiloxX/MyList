import "server-only";

import { cache } from "react";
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

const NUMERIC_ID_RE = /^\d+$/;

const loadAnilistBanner = cache(async (id: number): Promise<string | null> => {
  try {
    const data = await anilistQuery<BannerQueryResult>(BANNER_QUERY, { id }, { revalidate: 86400 });
    const malNode = Array.isArray(data.byMal?.media) ? data.byMal.media[0] : null;
    const alNode = Array.isArray(data.byAl?.media) ? data.byAl.media[0] : null;
    const banner = malNode?.bannerImage ?? alNode?.bannerImage ?? null;
    if (typeof banner !== "string" || banner.trim().length === 0) return null;
    try {
      const parsed = new URL(banner.trim());
      return parsed.protocol === "https:" ? parsed.toString() : null;
    } catch {
      return null;
    }
  } catch (error) {
    console.warn("[anilist-banner] failed:", error);
    return null;
  }
});

/**
 * Wide hero banner for an anime from AniList, keyed by its MAL or AniList id.
 * Returns a full image URL or null (no banner / no AniList entry / failure) —
 * callers then fall back to the blurred poster. Cached 24h + deduplicated per render.
 */
export async function getAnilistBanner(malId: string): Promise<string | null> {
  const trimmed = malId.trim();
  if (!NUMERIC_ID_RE.test(trimmed)) return null;
  const id = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return loadAnilistBanner(id);
}
