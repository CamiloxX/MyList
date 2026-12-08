import { isAllowedProxyImageUrl } from "@/lib/img-proxy";

/**
 * Tiny image proxy: decodes a base64url-encoded image URL from the path, fetches
 * it server-side and streams it back from our own domain. Lets provider logos
 * (TMDB / AniList) load even when a network filter or ad-blocker drops requests
 * to their origin host. Host-allowlisted to avoid being an open SSRF/proxy.
 */
const MAX_ENC_LENGTH = 2048;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/x-icon",
  "image/vnd.microsoft.icon",
]);

function resolveSafeContentType(headerValue: string | null): string | null {
  if (!headerValue) return "image/png";
  const mime = headerValue.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!mime) return "image/png";
  return ALLOWED_IMAGE_MIME_TYPES.has(mime) ? mime : null;
}

async function readImageBodyCapped(upstream: Response): Promise<ArrayBuffer | null> {
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) {
    const len = Number.parseInt(contentLength, 10);
    if (Number.isFinite(len) && len > MAX_IMAGE_BYTES) {
      await upstream.body?.cancel().catch(() => undefined);
      return null;
    }
  }

  if (!upstream.body) {
    const buf = await upstream.arrayBuffer();
    return buf.byteLength <= MAX_IMAGE_BYTES ? buf : null;
  }

  const reader = upstream.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (totalBytes + value.byteLength > MAX_IMAGE_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged.buffer;
}

async function fetchUpstreamWithRetry(url: string): Promise<Response | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const cacheInit: RequestInit =
        attempt === 0 ? { next: { revalidate: 86400 } } : { cache: "no-store" };
      const upstream = await fetch(url, {
        headers: { "User-Agent": "MyList/1.0" },
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
        ...cacheInit,
      });
      if (upstream.ok) return upstream;
      await upstream.body?.cancel().catch(() => undefined);
      if (upstream.status < 500) return null;
    } catch {
      // Retry once on transient connection or timeout errors (e.g. dual-stack connect timeouts).
    }
  }
  return null;
}

export async function GET(_req: Request, ctx: { params: Promise<{ enc: string }> }) {
  const { enc } = await ctx.params;
  if (!enc || enc.length > MAX_ENC_LENGTH || !BASE64URL_RE.test(enc)) {
    return new Response(null, { status: 400 });
  }

  let target: URL;
  try {
    target = new URL(Buffer.from(enc, "base64url").toString("utf8"));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!isAllowedProxyImageUrl(target)) {
    return new Response(null, { status: 400 });
  }

  const upstream = await fetchUpstreamWithRetry(target.toString());
  if (!upstream) return new Response(null, { status: 502 });

  const safeContentType = resolveSafeContentType(upstream.headers.get("content-type"));
  if (!safeContentType) {
    await upstream.body?.cancel().catch(() => undefined);
    return new Response(null, { status: 502 });
  }

  try {
    const body = await readImageBodyCapped(upstream);
    if (!body) return new Response(null, { status: 502 });

    return new Response(body, {
      headers: {
        "Content-Type": safeContentType,
        "Cache-Control": "public, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
