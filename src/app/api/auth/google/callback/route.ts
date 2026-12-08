import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  buildGoogleCallbackUrl,
  decodeGoogleOAuthCookie,
  exchangeGoogleCodeForTokens,
  GOOGLE_OAUTH_COOKIE_NAME,
  getGoogleOAuthCookieOptions,
  isDirectGoogleOAuthConfigured,
  resolveOriginFromHeaders,
  sanitizeInternalNextPath,
  timingSafeEqualString,
} from "@/features/auth/google-oauth";
import { serverEnv } from "@/lib/env/server";
import { createClient } from "@/lib/supabase/server";

/**
 * First-party Google OAuth 2.0 / OIDC callback hosted on our own domain.
 *
 * Exchanges Google's authorization code directly on the server and signs the
 * user into Supabase via `signInWithIdToken`, keeping our domain/brand on
 * Google's consent screen instead of `*.supabase.co`.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = resolveOriginFromHeaders(request.headers, url.origin);
  const cookieStore = await cookies();
  const rawCookie = cookieStore.get(GOOGLE_OAUTH_COOKIE_NAME)?.value;

  // Always clear the one-time OAuth transaction cookie immediately.
  cookieStore.set(GOOGLE_OAUTH_COOKIE_NAME, "", getGoogleOAuthCookieOptions(origin, 0));

  const providerError = url.searchParams.get("error");
  if (providerError === "access_denied") {
    return NextResponse.redirect(`${origin}/login`);
  }
  if (providerError) {
    console.warn("[api/auth/google/callback] Google OAuth error:", providerError);
    return NextResponse.redirect(`${origin}/login?error=oauth-failed`);
  }

  if (!isDirectGoogleOAuthConfigured(serverEnv)) {
    console.warn("[api/auth/google/callback] Google OAuth env vars are not configured");
    return NextResponse.redirect(`${origin}/login?error=oauth-failed`);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const stored = decodeGoogleOAuthCookie(rawCookie);

  if (!code || !state || !stored || !timingSafeEqualString(state, stored.state)) {
    console.warn("[api/auth/google/callback] invalid state or missing authorization code");
    return NextResponse.redirect(`${origin}/login?error=oauth-failed`);
  }

  const tokenResult = await exchangeGoogleCodeForTokens({
    code,
    clientId: serverEnv.GOOGLE_CLIENT_ID,
    clientSecret: serverEnv.GOOGLE_CLIENT_SECRET,
    redirectUri: buildGoogleCallbackUrl(origin),
    codeVerifier: stored.codeVerifier,
  });

  if (!tokenResult.ok) {
    console.warn("[api/auth/google/callback] token exchange failed:", tokenResult.error);
    return NextResponse.redirect(`${origin}/login?error=oauth-failed`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token: tokenResult.data.idToken,
    access_token: tokenResult.data.accessToken,
    nonce: stored.rawNonce,
  });

  if (error) {
    console.warn("[api/auth/google/callback] signInWithIdToken error:", error.message);
    return NextResponse.redirect(`${origin}/login?error=oauth-failed`);
  }

  const next = sanitizeInternalNextPath(stored.next, origin);
  return NextResponse.redirect(`${origin}${next}`);
}
