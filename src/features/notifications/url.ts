const MAX_ENDPOINT_LENGTH = 2048;
const MAX_PATH_LENGTH = 500;
const IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const NUMERIC_HOST_RE = /^(?:\d+|0x[0-9a-f]+)$/i;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Validates that a Web Push subscription endpoint is a public HTTPS URL.
 * Blocks `http://`, embedded credentials, `localhost`, `.local`/`.internal`,
 * and IP literals (IPv4, IPv6, decimal/hex integer IPs) to prevent SSRF when
 * the server dispatches notifications via `webpush.sendNotification`.
 */
export function isSafePushEndpoint(raw: string): boolean {
  if (!raw || raw.length > MAX_ENDPOINT_LENGTH || hasControlChars(raw)) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username !== "" || parsed.password !== "") return false;

  const host = parsed.hostname.toLowerCase();
  if (!host.includes(".")) return false;
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".localdomain")
  ) {
    return false;
  }
  if (host.startsWith("[") || host.includes(":")) return false;
  if (IPV4_RE.test(host) || NUMERIC_HOST_RE.test(host)) return false;

  return true;
}

/**
 * Validates an internal app path for notification click-through URLs.
 * Rejects external origins, protocol-relative `//`, `/\`, and control chars
 * so the Service Worker never navigates or opens a window to an external site.
 */
export function isSafeNotificationPath(raw: string): boolean {
  if (!raw || raw.length > MAX_PATH_LENGTH || hasControlChars(raw)) {
    return false;
  }
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return false;
  }
  try {
    const origin = "https://mylist.local";
    const dest = new URL(raw, origin);
    if (dest.origin !== origin) return false;
    const normalized = dest.pathname + dest.search + dest.hash;
    return (
      normalized.startsWith("/") && !normalized.startsWith("//") && !normalized.startsWith("/\\")
    );
  } catch {
    return false;
  }
}

export function sanitizeNotificationPath(
  raw: string | null | undefined,
  fallback = "/library",
): string {
  const trimmed = raw?.trim();
  if (!trimmed || !isSafeNotificationPath(trimmed)) return fallback;
  const origin = "https://mylist.local";
  const dest = new URL(trimmed, origin);
  return dest.pathname + dest.search + dest.hash;
}
