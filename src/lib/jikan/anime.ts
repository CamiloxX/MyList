import "server-only";

import { fetchAnilistMediaBySourceId } from "@/lib/anilist/media";
import { mapAnilistToJikanAnime } from "@/lib/anilist/transform";
import type { JikanAnime } from "./schemas";

/**
 * Full anime metadata for one anime by MAL or AniList id, fetched from AniList
 * GraphQL and mapped to `JikanAnime`. Cached 24h; null on failure.
 */
export async function getJikanAnimeById(malId: string | number): Promise<JikanAnime | null> {
  try {
    const media = await fetchAnilistMediaBySourceId(malId, 86400);
    return media ? mapAnilistToJikanAnime(media) : null;
  } catch (error) {
    console.warn("[anilist-anime] failed:", error);
    return null;
  }
}
