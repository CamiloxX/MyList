import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const GOOGLE_OAUTH_COOKIE_NAME = "mylist_google_oauth";
export const GOOGLE_OAUTH_CALLBACK_PATH = "/api/auth/google/callback";
export const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";

const HOST_HEADER_RE = /^(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::\d{1,5})?$/i;

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

const googleOAuthCookieSchema = z.object({
  state: z.string().min(16).max(256),
  codeVerifier: z.string().min(32).max(256),
  rawNonce: z.string().min(16).max(256),
  next: z
    .string()
    .max(1024)
    .refine(
      (v) =>
        v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") && !hasControlChars(v),
    ),
});

export type GoogleOAuthCookiePayload = z.infer<typeof googleOAuthCookieSchema>;

const googleTokenResponseSchema = z.object({
  id_token: z.string().min(1),
  access_token: z.string().min(1).optional(),
});

export type GoogleTokenExchangeResult =
  | { ok: true; data: { idToken: string; accessToken?: string } }
  | { ok: false; error: string };

export function isDirectGoogleOAuthConfigured(env: {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}): env is { GOOGLE_CLIENT_ID: string; GOOGLE_CLIENT_SECRET: string } {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

/**
 * Resolves the canonical request origin behind Vercel / reverse proxies.
 * Uses the first value of comma-separated forwarding headers if present, and
 * validates RFC host[:port] shape to block header-injection / open-redirect
 * tampering.
 */
export function resolveOriginFromHeaders(
  headersLike: Pick<Headers, "get">,
  fallbackOrigin = "http://localhost:3000",
): string {
  let safeFallback = "http://localhost:3000";
  try {
    safeFallback = new URL(fallbackOrigin).origin;
  } catch {
    // Keep localhost fallback if fallbackOrigin itself is malformed.
  }

  const rawHost = headersLike.get("x-forwarded-host") ?? headersLike.get("host");
  const host = rawHost?.split(",")[0]?.trim();

  if (!host || !HOST_HEADER_RE.test(host)) {
    return safeFallback;
  }

  const rawProto = headersLike.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const prelimProto = rawProto === "http" || rawProto === "https" ? rawProto : "https";

  let parsed: URL;
  try {
    parsed = new URL(`${prelimProto}://${host}`);
  } catch {
    return safeFallback;
  }

  if (parsed.username !== "" || parsed.password !== "" || parsed.pathname !== "/") {
    return safeFallback;
  }

  const isLocal =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "[::1]";
  const protocol =
    rawProto === "http" || rawProto === "https" ? rawProto : isLocal ? "http" : "https";

  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return safeFallback;
  }
}

export function buildGoogleCallbackUrl(origin: string): string {
  return `${origin}${GOOGLE_OAUTH_CALLBACK_PATH}`;
}

/**
 * Accepts only a strictly-internal destination (single leading slash, no
 * control chars, no protocol-relative `//host`, no `/\host` backslash trick,
 * same origin both before and after URL normalization).
 */
export function sanitizeInternalNextPath(
  raw: string | null | undefined,
  origin = "http://localhost:3000",
): string {
  const candidate = raw ?? "/library";
  if (
    hasControlChars(candidate) ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.startsWith("/\\")
  ) {
    return "/library";
  }
  try {
    const dest = new URL(candidate, origin);
    if (dest.origin !== origin) return "/library";
    const normalized = dest.pathname + dest.search + dest.hash;
    if (
      !normalized.startsWith("/") ||
      normalized.startsWith("//") ||
      normalized.startsWith("/\\")
    ) {
      return "/library";
    }
    return normalized;
  } catch {
    return "/library";
  }
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function encodeGoogleOAuthCookie(payload: GoogleOAuthCookiePayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeGoogleOAuthCookie(
  raw: string | undefined | null,
): GoogleOAuthCookiePayload | null {
  if (!raw || raw.length > 4096) return null;
  try {
    const json = Buffer.from(raw, "base64url").toString("utf8");
    const parsedJson: unknown = JSON.parse(json);
    const parsed = googleOAuthCookieSchema.safeParse(parsedJson);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function getGoogleOAuthCookieOptions(origin: string, maxAge = 600) {
  return {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax" as const,
    path: GOOGLE_OAUTH_CALLBACK_PATH,
    maxAge,
  };
}

/**
 * Generates PKCE S256, CSRF state, and OIDC nonce (sending SHA-256 hex to Google
 * while keeping the raw nonce in the HttpOnly cookie so Supabase GoTrue verifies
 * `sha256(rawNonce) === idToken.nonce`).
 */
export function createGoogleOAuthTransaction(params: {
  clientId: string;
  redirectUri: string;
  nextPath?: string;
}) {
  const state = randomBytes(24).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  const rawNonce = randomBytes(24).toString("base64url");
  const codeChallenge = sha256Base64Url(codeVerifier);
  const hashedNonce = sha256Hex(rawNonce);
  const next = sanitizeInternalNextPath(params.nextPath);

  const authUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  authUrl.searchParams.set("client_id", params.clientId);
  authUrl.searchParams.set("redirect_uri", params.redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("nonce", hashedNonce);
  authUrl.searchParams.set("code_challenge", codeChallenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  const cookieValue = encodeGoogleOAuthCookie({
    state,
    codeVerifier,
    rawNonce,
    next,
  });

  return {
    authorizeUrl: authUrl.toString(),
    cookieValue,
    state,
    codeVerifier,
    rawNonce,
    hashedNonce,
    next,
  };
}

export async function exchangeGoogleCodeForTokens(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<GoogleTokenExchangeResult> {
  try {
    const body = new URLSearchParams({
      code: params.code,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: "authorization_code",
      code_verifier: params.codeVerifier,
    });

    const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      return {
        ok: false,
        error: `Google token endpoint returned HTTP ${response.status}: ${errorText.slice(0, 200)}`,
      };
    }

    const json: unknown = await response.json();
    const parsed = googleTokenResponseSchema.safeParse(json);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Google token response omitted a valid id_token",
      };
    }

    return {
      ok: true,
      data: {
        idToken: parsed.data.id_token,
        accessToken: parsed.data.access_token,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Unknown Google token exchange error",
    };
  }
}
