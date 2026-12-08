import "server-only";

import { serverEnv } from "@/lib/env/server";

// Re-export the pure image-URL helper so existing server-side imports keep
// working unchanged. Client components must import from "./images" directly
// to avoid pulling this server-only module into their bundle.
export { tmdbImage } from "./images";

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_ORIGIN = "https://api.themoviedb.org";

export type TmdbFetchOptions = {
  query?: Record<string, string | number | undefined>;
  /** Cache strategy. Default: 1 hour for catalog data; pass `0` to disable. */
  revalidate?: number | false;
  /** Request timeout in milliseconds. Default 8000ms. */
  timeoutMs?: number;
};

function getTmdbRetryDelayMs(response: Response | null): number {
  const retryAfter = response?.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number.parseInt(retryAfter, 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 1500);
    }
  }
  return 350;
}

/**
 * Fetches a TMDB API endpoint with the configured API key.
 * Throws on non-2xx responses with a descriptive message.
 */
export async function tmdbFetch<T>(path: string, options: TmdbFetchOptions = {}): Promise<T> {
  if (!path.startsWith("/") || path.includes("?") || path.includes("#") || path.includes("\\")) {
    throw new Error("Invalid TMDB request path");
  }

  const url = new URL(`${TMDB_BASE_URL}${path}`);
  // Defense-in-depth against a user-controlled `path` (e.g. an unvalidated
  // source_id with "../" or "?"): reject anything that escapes the TMDB v3 host
  // or path prefix before the request carries our secret api_key.
  if (url.origin !== TMDB_ORIGIN || !url.pathname.startsWith("/3/")) {
    throw new Error("Invalid TMDB request path");
  }
  url.searchParams.set("api_key", serverEnv.TMDB_API_KEY);
  url.searchParams.set("language", "es-ES");

  if (options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value === undefined || value === null) continue;
      url.searchParams.set(key, String(value));
    }
  }

  const timeoutMs = options.timeoutMs ?? 8000;
  const cachedInit: RequestInit = {
    next:
      options.revalidate === false ? { revalidate: 0 } : { revalidate: options.revalidate ?? 3600 },
  };

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response | null = null;
    try {
      const cacheInit: RequestInit = attempt === 0 ? cachedInit : { cache: "no-store" };
      response = await fetch(url.toString(), {
        signal: AbortSignal.timeout(timeoutMs),
        ...cacheInit,
      });
    } catch (error) {
      lastError = error;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, getTmdbRetryDelayMs(null)));
        continue;
      }
      throw error instanceof Error ? error : new Error("TMDB network request failed");
    }

    if (response.ok) {
      try {
        return (await response.json()) as T;
      } catch {
        throw new Error("TMDB returned invalid JSON payload");
      }
    }

    if ((response.status === 429 || response.status >= 500) && attempt === 0) {
      const delayMs = getTmdbRetryDelayMs(response);
      await response.body?.cancel().catch(() => undefined);
      lastError = new Error(`TMDB request failed (${response.status} ${response.statusText})`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }

    const body = await response.text().catch(() => "");
    throw new Error(`TMDB request failed (${response.status} ${response.statusText}): ${body}`);
  }

  throw lastError instanceof Error ? lastError : new Error("TMDB request failed after retry");
}
