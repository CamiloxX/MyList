/**
 * Validates poster image URLs and checks whether Next.js Image Optimization is
 * configured for the target hostname/path in `next.config.ts`.
 * Passing an unconfigured hostname to `<Image />` throws synchronously during SSR,
 * so non-allowlisted HTTPS/HTTP URLs fall back to `unoptimized`.
 */

export function normalizePosterSrc(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return null;
    }
    if (url.username !== "" || url.password !== "") {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

export function isNextImageOptimizable(src: string): boolean {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }

  if (url.protocol !== "https:") return false;
  if (url.port !== "" || url.username !== "" || url.password !== "") return false;

  const host = url.hostname.toLowerCase();
  const path = url.pathname;

  if (host === "image.tmdb.org") return path.startsWith("/t/p/");
  if (host === "cdn.myanimelist.net") return true;
  if (host === "myanimelist.net") return path.startsWith("/images/");
  if (host === "anilist.co" || host.endsWith(".anilist.co")) return true;
  if (host === "img.anili.st") return true;
  if (host === "kefozbpfdbcdtsykbhws.supabase.co") {
    return path.startsWith("/storage/v1/object/public/");
  }

  return false;
}
