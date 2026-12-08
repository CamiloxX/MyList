const ALLOWED_TMDB_HOST = "image.tmdb.org";

/**
 * Validates that a parsed URL points to an allowlisted HTTPS image host
 * (TMDB `/t/p/` or AniList CDN subdomains) with no custom port or credentials.
 */
export function isAllowedProxyImageUrl(target: URL): boolean {
  if (target.protocol !== "https:") return false;
  if (target.port !== "" || target.username !== "" || target.password !== "") return false;
  const hostname = target.hostname.toLowerCase();
  if (hostname === ALLOWED_TMDB_HOST) {
    return target.pathname.startsWith("/t/p/");
  }
  return hostname.endsWith(".anilist.co");
}

/**
 * Routes a remote image through our own `/api/img` proxy so the browser loads it
 * from OUR domain instead of the origin host. Provider logos (image.tmdb.org,
 * s4.anilist.co) are a frequent target of ad/tracking blockers and network
 * filters that drop them by host or by the `/link/icon/` path — proxying dodges
 * that, since the request now goes to our domain and the original URL is
 * base64url-encoded into the path (so a blocker can't pattern-match it).
 *
 * Server-side use only (uses Buffer); the provider rows that call it are server
 * components. Returns null for falsy or non-allowlisted URLs so callers can skip the <img>.
 */
export function proxyImg(url: string | null | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  try {
    const target = new URL(trimmed);
    if (!isAllowedProxyImageUrl(target)) return null;
    return `/api/img/${Buffer.from(target.toString(), "utf8").toString("base64url")}`;
  } catch {
    return null;
  }
}
