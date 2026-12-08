import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildGoogleCallbackUrl,
  createGoogleOAuthTransaction,
  decodeGoogleOAuthCookie,
  exchangeGoogleCodeForTokens,
  GOOGLE_AUTH_ENDPOINT,
  isDirectGoogleOAuthConfigured,
  resolveOriginFromHeaders,
  sanitizeInternalNextPath,
  sha256Base64Url,
  sha256Hex,
  timingSafeEqualString,
} from "@/features/auth/google-oauth";

describe("first-party Google OAuth helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("detects when direct Google OAuth env credentials are complete", () => {
    expect(isDirectGoogleOAuthConfigured({})).toBe(false);
    expect(isDirectGoogleOAuthConfigured({ GOOGLE_CLIENT_ID: "cid" })).toBe(false);
    expect(isDirectGoogleOAuthConfigured({ GOOGLE_CLIENT_SECRET: "sec" })).toBe(false);
    expect(
      isDirectGoogleOAuthConfigured({
        GOOGLE_CLIENT_ID: "cid",
        GOOGLE_CLIENT_SECRET: "sec",
      }),
    ).toBe(true);
  });

  it("resolves canonical origin from forwarding headers and localhost", () => {
    const prodHeaders = new Headers({
      "x-forwarded-host": "my-list-henna.vercel.app, proxy.internal",
      "x-forwarded-proto": "https, http",
    });
    expect(resolveOriginFromHeaders(prodHeaders)).toBe("https://my-list-henna.vercel.app");

    const localHeaders = new Headers({ host: "localhost:3000" });
    expect(resolveOriginFromHeaders(localHeaders)).toBe("http://localhost:3000");

    const emptyHeaders = new Headers();
    expect(resolveOriginFromHeaders(emptyHeaders, "https://mylist.example/path")).toBe(
      "https://mylist.example",
    );
  });

  it("sanitizes internal next paths and blocks open redirects", () => {
    expect(sanitizeInternalNextPath("/library?tab=anime#top")).toBe("/library?tab=anime#top");
    expect(sanitizeInternalNextPath(null)).toBe("/library");
    expect(sanitizeInternalNextPath("//evil.com/phish")).toBe("/library");
    expect(sanitizeInternalNextPath("/\\evil.com/phish")).toBe("/library");
    expect(sanitizeInternalNextPath("https://evil.com")).toBe("/library");
    expect(sanitizeInternalNextPath("@evil.com/path")).toBe("/library");
  });

  it("creates PKCE S256 + SHA-256 hex nonce transaction and round-trips cookie payload", () => {
    const callbackUrl = buildGoogleCallbackUrl("https://my-list-henna.vercel.app");
    expect(callbackUrl).toBe("https://my-list-henna.vercel.app/api/auth/google/callback");

    const tx = createGoogleOAuthTransaction({
      clientId: "client-id-123.apps.googleusercontent.com",
      redirectUri: callbackUrl,
      nextPath: "/discover",
    });

    const authUrl = new URL(tx.authorizeUrl);
    expect(`${authUrl.origin}${authUrl.pathname}`).toBe(GOOGLE_AUTH_ENDPOINT);
    expect(authUrl.searchParams.get("client_id")).toBe("client-id-123.apps.googleusercontent.com");
    expect(authUrl.searchParams.get("redirect_uri")).toBe(callbackUrl);
    expect(authUrl.searchParams.get("redirect_uri")).not.toContain("supabase.co");
    expect(authUrl.searchParams.get("response_type")).toBe("code");
    expect(authUrl.searchParams.get("scope")).toBe("openid email profile");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    expect(authUrl.searchParams.get("code_challenge")).toBe(sha256Base64Url(tx.codeVerifier));
    expect(authUrl.searchParams.get("nonce")).toBe(sha256Hex(tx.rawNonce));
    expect(authUrl.searchParams.get("nonce")).not.toBe(tx.rawNonce);
    expect(authUrl.searchParams.get("state")).toBe(tx.state);

    const decoded = decodeGoogleOAuthCookie(tx.cookieValue);
    expect(decoded).toEqual({
      state: tx.state,
      codeVerifier: tx.codeVerifier,
      rawNonce: tx.rawNonce,
      next: "/discover",
    });
    expect(decodeGoogleOAuthCookie("not-valid-base64-json")).toBeNull();
  });

  it("compares CSRF states in constant time", () => {
    expect(timingSafeEqualString("abc123", "abc123")).toBe(true);
    expect(timingSafeEqualString("abc123", "abc124")).toBe(false);
    expect(timingSafeEqualString("abc123", "abc1234")).toBe(false);
  });

  it("exchanges authorization code for id_token and access_token and reports errors cleanly", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ id_token: "id.jwt.token", access_token: "ya29.access" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const okResult = await exchangeGoogleCodeForTokens({
      code: "auth-code",
      clientId: "cid",
      clientSecret: "sec",
      redirectUri: "https://my-list-henna.vercel.app/api/auth/google/callback",
      codeVerifier: "verifier",
    });

    expect(okResult).toEqual({
      ok: true,
      data: { idToken: "id.jwt.token", accessToken: "ya29.access" },
    });

    fetchMock.mockResolvedValueOnce(new Response("invalid_grant", { status: 400 }));
    const errStatus = await exchangeGoogleCodeForTokens({
      code: "bad-code",
      clientId: "cid",
      clientSecret: "sec",
      redirectUri: "https://my-list-henna.vercel.app/api/auth/google/callback",
      codeVerifier: "verifier",
    });
    expect(errStatus.ok).toBe(false);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ access_token: "no-id-token" }), { status: 200 }),
    );
    const missingToken = await exchangeGoogleCodeForTokens({
      code: "code-2",
      clientId: "cid",
      clientSecret: "sec",
      redirectUri: "https://my-list-henna.vercel.app/api/auth/google/callback",
      codeVerifier: "verifier",
    });
    expect(missingToken.ok).toBe(false);
  });
});
