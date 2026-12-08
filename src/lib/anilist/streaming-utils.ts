export type StreamingLink = {
  site?: string | null;
  url?: string | null;
  type?: string | null;
  icon?: string | null;
  color?: string | null;
};

export type AnimeStreamingProvider = {
  /** Provider/site name (e.g. "Crunchyroll"). */
  name: string;
  /** Deep link to the title on that provider. */
  url: string;
  /** AniList-hosted brand icon, or null when unavailable / non-https. */
  iconUrl: string | null;
  /** Validated uppercase #RRGGBB brand background color, or null if absent/invalid. */
  color: string | null;
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const FALLBACK_TILE_COLOR = "#18181B";

/**
 * Normalizes a CSS hex color (`#rgb` or `#rrggbb`) to uppercase `#RRGGBB`,
 * or returns null when absent or invalid.
 */
export function safeHexColor(color: string | null | undefined): string | null {
  if (typeof color !== "string") return null;
  const trimmed = color.trim();
  const match = HEX_COLOR_RE.exec(trimmed);
  if (!match) return null;
  const digits = match[1];
  if (!digits) return null;
  if (digits.length === 3) {
    const [r, g, b] = digits.toUpperCase().split("");
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return `#${digits.toUpperCase()}`;
}

function srgbToLinear(channel: number): number {
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/**
 * Picks a contrast-safe dark/tinted background for AniList's white-silhouette
 * PNG provider icons (`externalLinks.icon`). Falls back to dark zinc (`#18181B`)
 * when `color` is missing, invalid, or too bright/near-white (`luminance >= 0.72`).
 */
export function resolveProviderTileColor(color: string | null | undefined): string {
  const normalized = safeHexColor(color);
  if (!normalized) return FALLBACK_TILE_COLOR;

  const r = Number.parseInt(normalized.slice(1, 3), 16) / 255;
  const g = Number.parseInt(normalized.slice(3, 5), 16) / 255;
  const b = Number.parseInt(normalized.slice(5, 7), 16) / 255;
  const luminance = 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);

  return luminance >= 0.72 ? FALLBACK_TILE_COLOR : normalized;
}

/**
 * Accepts any https icon URL and drops blanks or non-https values.
 */
export function safeIcon(icon: string | null | undefined): string | null {
  if (typeof icon !== "string" || icon.trim().length === 0) return null;
  try {
    const parsed = new URL(icon.trim());
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function safeStreamingUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string" || url.trim().length === 0) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Filters AniList `externalLinks` to validated STREAMING entries, preserves
 * order, and deduplicates case-insensitively by provider name while upgrading
 * `iconUrl` / `color` if a later duplicate carries metadata the first lacked.
 */
export function parseAnilistStreamingLinks(
  links: readonly (StreamingLink | null | undefined)[] | null | undefined,
): AnimeStreamingProvider[] {
  if (!Array.isArray(links)) return [];

  const byKey = new Map<string, AnimeStreamingProvider>();
  const out: AnimeStreamingProvider[] = [];

  for (const link of links) {
    if (link?.type !== "STREAMING") continue;
    const name = typeof link.site === "string" ? link.site.trim() : "";
    const url = safeStreamingUrl(link.url);
    if (!name || !url) continue;

    const iconUrl = safeIcon(link.icon);
    const color = safeHexColor(link.color);
    const key = name.toLowerCase();
    const existing = byKey.get(key);

    if (existing) {
      if (!existing.iconUrl && iconUrl) existing.iconUrl = iconUrl;
      if (!existing.color && color) existing.color = color;
      continue;
    }

    const entry: AnimeStreamingProvider = { name, url, iconUrl, color };
    byKey.set(key, entry);
    out.push(entry);
  }

  return out;
}
