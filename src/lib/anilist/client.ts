import "server-only";

import { serverEnv } from "@/lib/env/server";

export type AnilistRequestOptions = {
  /** Cache TTL in seconds. Default 1 hour. Pass `false` to disable caching. */
  revalidate?: number | false;
  /** Request timeout in milliseconds. Default 8000ms. */
  timeoutMs?: number;
};

type GraphqlResponse<T> = {
  data?: T | null;
  errors?: Array<{ message?: string; status?: number }>;
};

function getRetryDelayMs(response: Response | null, attempt: number): number {
  const retryAfter = response?.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number.parseInt(retryAfter, 10);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 2500);
    }
  }
  return 700 * (attempt + 1);
}

/**
 * Executes a GraphQL query against the configured AniList endpoint (`serverEnv.ANILIST_API_URL`).
 * Handles timeouts, rate limits (429 with Retry-After), and transient 5xx responses with retries.
 */
export async function anilistQuery<T>(
  query: string,
  variables?: Record<string, unknown>,
  options: AnilistRequestOptions = {},
): Promise<T> {
  const endpointUrl = new URL(serverEnv.ANILIST_API_URL);
  if (endpointUrl.protocol !== "https:") {
    throw new Error("Invalid AniList API URL protocol");
  }

  const cachedInit: RequestInit = {
    next:
      options.revalidate === false || options.revalidate === 0
        ? { revalidate: 0 }
        : { revalidate: options.revalidate ?? 3600 },
  };
  const timeoutMs = options.timeoutMs ?? 8000;
  const body = JSON.stringify({ query, variables: variables ?? {} });

  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response | null = null;
    try {
      const cacheOptions: RequestInit = attempt === 0 ? cachedInit : { cache: "no-store" };
      response = await fetch(endpointUrl.toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body,
        signal: AbortSignal.timeout(timeoutMs),
        ...cacheOptions,
      });
    } catch (err) {
      lastError = err;
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, getRetryDelayMs(null, attempt)));
      }
      continue;
    }

    if (response.ok) {
      let payload: GraphqlResponse<T> | null = null;
      try {
        payload = (await response.json()) as GraphqlResponse<T> | null;
      } catch {
        throw new Error("AniList returned invalid JSON response");
      }
      if (!payload || typeof payload !== "object" || !payload.data) {
        if (payload && Array.isArray(payload.errors) && payload.errors.length > 0) {
          const msg = payload.errors.map((e) => e.message ?? "unknown").join("; ");
          throw new Error(`AniList GraphQL error: ${msg}`);
        }
        throw new Error("AniList returned empty data");
      }
      return payload.data;
    }

    if (response.status === 429 || response.status >= 500) {
      const delayMs = getRetryDelayMs(response, attempt);
      await response.body?.cancel().catch(() => undefined);
      lastError = new Error(`AniList ${response.status} ${response.statusText}`);
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      continue;
    }

    const text = await response.text().catch(() => "");
    throw new Error(`AniList request failed (${response.status}): ${text}`);
  }

  throw lastError ?? new Error("AniList request failed after retries");
}
