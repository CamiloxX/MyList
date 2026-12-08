import "server-only";

import { fetchAnilistMediaBySourceId } from "@/lib/anilist/media";
import { mapAnilistToJikanAnime } from "@/lib/anilist/transform";
import { jikanTitle } from "./search";

export type JikanTrailer = { youtubeKey: string; name: string };

const YOUTUBE_KEY_RE = /^[A-Za-z0-9_-]{4,64}$/;

/**
 * Returns the YouTube trailer attached to an anime entry on AniList, keyed by
 * MAL or AniList id. Returns null when no YouTube trailer exists or on error.
 */
export async function getJikanTrailer(malId: string): Promise<JikanTrailer | null> {
  try {
    const media = await fetchAnilistMediaBySourceId(malId, 86400);
    const youtubeKey = media?.trailer?.id?.trim();
    if (!media || !youtubeKey || media.trailer?.site?.toLowerCase() !== "youtube") {
      return null;
    }
    if (!YOUTUBE_KEY_RE.test(youtubeKey)) {
      return null;
    }
    const name = jikanTitle(mapAnilistToJikanAnime(media));
    return { youtubeKey, name };
  } catch (error) {
    console.warn("[anilist-trailer] failed:", error);
    return null;
  }
}
