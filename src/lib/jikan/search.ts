import "server-only";

import { searchAnilistAnime } from "@/lib/anilist/media";
import type { JikanAnime } from "./schemas";

export type { JikanAnime } from "./schemas";

/**
 * Search AniList GraphQL for anime by free-text query.
 * Preserves the `searchJikan` export name and `JikanAnime` shape so existing
 * search, watch-order, and admin pickers work seamlessly without Jikan.
 */
export async function searchJikan(query: string): Promise<JikanAnime[]> {
  return searchAnilistAnime(query);
}

/** Display title preference: english → romaji (title) → japanese. */
export function jikanTitle(item: JikanAnime): string {
  return (
    item.title_english?.trim() ||
    item.title?.trim() ||
    item.title_japanese?.trim() ||
    `MAL #${item.mal_id}`
  );
}

/** Original (romaji/japanese) title, if different from the display title. */
export function jikanOriginalTitle(item: JikanAnime): string | undefined {
  const display = jikanTitle(item);
  const original = item.title?.trim() || item.title_japanese?.trim();
  return original && original !== display ? original : undefined;
}

/** Pick the best poster URL (large > image > small). */
export function jikanPoster(item: JikanAnime): string | null {
  const raw =
    item.images?.webp?.large_image_url ??
    item.images?.jpg?.large_image_url ??
    item.images?.webp?.image_url ??
    item.images?.jpg?.image_url ??
    null;
  return normalizeMalImageUrl(raw);
}

/**
 * Legacy MAL entries may still carry `myanimelist.net` image URLs in stored
 * metadata. The first form gets blocked by Next's image optimizer when local DNS
 * resolves it to a private IP (VPN/WARP/captive setups). Rewriting to the CDN
 * avoids the issue without changing the asset; AniList CDN URLs pass untouched.
 */
function normalizeMalImageUrl(url: string | null): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  return trimmed
    .replace(/^https?:\/\/myanimelist\.net\//i, "https://cdn.myanimelist.net/")
    .replace(/^http:\/\/cdn\.myanimelist\.net\//i, "https://cdn.myanimelist.net/");
}

/** Spanish label for anime media type. */
export function jikanFormatLabel(item: JikanAnime): string {
  switch (item.type) {
    case "Movie":
      return "Película";
    case "TV":
      return "TV";
    case "TV Short":
      return "TV Corto";
    case "OVA":
      return "OVA";
    case "ONA":
      return "ONA";
    case "Special":
      return "Especial";
    case "Music":
      return "Música";
    default:
      return item.type ?? "Anime";
  }
}

/** Extract numeric duration in minutes from `duration` string (e.g. "23 min per ep"). */
export function jikanDurationMinutes(item: JikanAnime): number | null {
  if (!item.duration) return null;
  const match = item.duration.match(/(\d+)\s*min/);
  if (!match?.[1]) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : null;
}
