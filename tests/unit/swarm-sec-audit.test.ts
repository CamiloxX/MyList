import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCreateClient,
  mockCreateServiceRoleClient,
  mockGetLocale,
  mockRevalidatePath,
  mockServerEnv,
  mockGetTmdbTvSummary,
  mockEvaluateAndPersist,
  mockSendNotification,
} = vi.hoisted(() => ({
  mockCreateClient: vi.fn(),
  mockCreateServiceRoleClient: vi.fn(),
  mockGetLocale: vi.fn().mockResolvedValue("es"),
  mockRevalidatePath: vi.fn(),
  mockServerEnv: {
    NEXT_PUBLIC_SUPABASE_URL: "http://test.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key",
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: "BTestPublicKey123",
    TMDB_API_KEY: "test-tmdb-key",
    ANILIST_API_URL: "https://graphql.anilist.co",
    VAPID_PRIVATE_KEY: "test-private-key",
    VAPID_SUBJECT: "mailto:admin@example.com",
    CRON_SECRET: undefined as string | undefined,
    GOOGLE_CLIENT_ID: undefined as string | undefined,
    GOOGLE_CLIENT_SECRET: undefined as string | undefined,
    NODE_ENV: "test" as const,
  },
  mockGetTmdbTvSummary: vi.fn(),
  mockEvaluateAndPersist: vi.fn().mockResolvedValue([]),
  mockSendNotification: vi.fn().mockResolvedValue({ statusCode: 201 }),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mockCreateClient,
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

vi.mock("@/lib/env/server", () => ({
  serverEnv: mockServerEnv,
}));

vi.mock("@/lib/env/client", () => ({
  clientEnv: {
    NEXT_PUBLIC_SUPABASE_URL: mockServerEnv.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: mockServerEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: mockServerEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
  },
}));

vi.mock("next-intl/server", () => ({
  getLocale: mockGetLocale,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("@/lib/tmdb/tv", () => ({
  getTmdbTvSummary: mockGetTmdbTvSummary,
  getTmdbTvLastEpisode: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/features/badges/evaluator", () => ({
  evaluateAndPersist: mockEvaluateAndPersist,
}));

vi.mock("web-push", () => ({
  default: {
    setVapidDetails: vi.fn(),
    sendNotification: mockSendNotification,
  },
  WebPushError: class WebPushError extends Error {
    statusCode: number;
    constructor(message: string, statusCode: number) {
      super(message);
      this.statusCode = statusCode;
    }
  },
}));

import {
  getSeriesSeasonsForBadge,
  searchUsersForGrant,
  setListOfficial,
  uploadBadgeIcon,
} from "@/features/admin/actions";
import { getBadgesForAdmin } from "@/features/admin/queries";
import { changePassword } from "@/features/auth/actions";
import {
  decodeGoogleOAuthCookie,
  resolveOriginFromHeaders,
  sanitizeInternalNextPath,
} from "@/features/auth/google-oauth";
import { registerSchema } from "@/features/auth/schemas";
import { deleteChatMessage } from "@/features/chat/actions";
import { exportLibrary } from "@/features/export/actions";
import { csvEscape, type ExportPayload, toCsv, toTxt } from "@/features/export/format";
import { importLibrary } from "@/features/import/actions";
import { importEntrySchema, importItemSchema } from "@/features/import/schemas";
import {
  broadcastPushToAll,
  createScheduledNotification,
  subscribeToPush,
} from "@/features/notifications/actions";
import { withCronAuth } from "@/features/notifications/cron-auth";
import { dispatchDueNotifications } from "@/features/notifications/dispatch";
import {
  isSafeNotificationPath,
  isSafePushEndpoint,
  sanitizeNotificationPath,
} from "@/features/notifications/url";
import { setProfilePublic, uploadAvatar } from "@/features/profile/actions";
import { matchesImageHeader, matchesImageMagicBytes } from "@/features/profile/image-validation";
import { deleteComment, editComment } from "@/features/title-comments/actions";
import { listCommentsByTitle } from "@/features/title-comments/queries";
import {
  commentCreateSchema,
  commentEditSchema,
  titleRefSchema,
} from "@/features/title-comments/schemas";

describe("export CSV formula injection & TXT sanitization", () => {
  it("neutralizes all dangerous CSV formula prefixes (=, +, -, @, tab, CR) and leading spaces", () => {
    expect(csvEscape("=1+1")).toBe("'=1+1");
    expect(csvEscape("+cmd|'/C calc'!A0")).toBe("'+cmd|'/C calc'!A0");
    expect(csvEscape("-2+3")).toBe("'-2+3");
    expect(csvEscape("@SUM(1+1)")).toBe("'@SUM(1+1)");
    expect(csvEscape("\t=1+1")).toBe("'\t=1+1");
    expect(csvEscape("\r=1+1")).toBe('"\'\r=1+1"');
    expect(csvEscape("  =cmd()")).toBe("'  =cmd()");
    expect(csvEscape('=HYPERLINK("https://evil.com","click")')).toBe(
      '"\'=HYPERLINK(""https://evil.com"",""click"")"',
    );
  });

  it("quotes fields containing carriage returns and preserves safe values", () => {
    expect(csvEscape("line1\rline2")).toBe('"line1\rline2"');
    expect(csvEscape("The Matrix")).toBe("The Matrix");
    expect(csvEscape(2026)).toBe("2026");
    expect(csvEscape(null)).toBe("");
    expect(csvEscape(undefined)).toBe("");
  });

  it("emits UTF-8 BOM CSV with formula neutralization and flattens CR/LF in TXT notes", () => {
    const payload: ExportPayload = {
      format_version: 1,
      exported_at: "2026-05-01T00:00:00.000Z",
      user_email: "user@example.com",
      items_count: 1,
      entries_count: 1,
      items: [
        {
          id: "550e8400-e29b-41d4-a716-446655440000",
          source: "tmdb",
          source_id: "603",
          kind: "movie",
          title: "=cmd|'/C calc'!A0",
          original_title: "+original",
          year: 1999,
          runtime_minutes: 136,
          episode_count: null,
          episodes_watched: 0,
          poster_url: "https://image.tmdb.org/t/p/w342/abc.jpg",
          status: "watched",
          genres: ["Action"],
          created_at: "2026-05-01T00:00:00.000Z",
          updated_at: "2026-05-01T00:00:00.000Z",
        },
      ],
      entries: [
        {
          id: "550e8400-e29b-41d4-a716-446655440001",
          media_item_id: "550e8400-e29b-41d4-a716-446655440000",
          watched_on: "2026-05-01",
          rating: 9,
          platform: "@Netflix",
          season_number: null,
          notes: "Great\r\nFake Header",
          created_at: "2026-05-01T00:00:00.000Z",
        },
      ],
    };

    const csv = toCsv(payload);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=cmd|'/C calc'!A0");
    expect(csv).toContain("'+original");
    expect(csv).toContain("'@Netflix");
    expect(csv).toContain('"Great\r\nFake Header"');

    const txt = toTxt(payload, "en");
    expect(txt).toContain('" Great Fake Header"');
  });

  it("rejects unsupported export formats cleanly without throwing", async () => {
    const res = await exportLibrary("xml" as never);
    expect(res).toEqual({ ok: false, error: "queryFailed" });
  });
});

describe("import JSON schema & deduplication hardening", () => {
  const validItem = {
    id: "550e8400-e29b-41d4-a716-446655440000",
    source: "tmdb" as const,
    source_id: "603",
    kind: "movie" as const,
    title: "The Matrix",
    status: "watched" as const,
  };

  it("blocks dangerous poster_url schemes while normalizing empty string to null", () => {
    expect(
      importItemSchema.safeParse({ ...validItem, poster_url: "javascript:alert(1)" }).success,
    ).toBe(false);
    expect(
      importItemSchema.safeParse({ ...validItem, poster_url: "data:text/html,<script>" }).success,
    ).toBe(false);
    expect(importItemSchema.safeParse({ ...validItem, poster_url: "not-a-url" }).success).toBe(
      false,
    );

    const emptyPoster = importItemSchema.parse({ ...validItem, poster_url: "   " });
    expect(emptyPoster.poster_url).toBeNull();

    const validPoster = importItemSchema.parse({
      ...validItem,
      poster_url: "https://image.tmdb.org/t/p/w342/matrix.jpg",
    });
    expect(validPoster.poster_url).toBe("https://image.tmdb.org/t/p/w342/matrix.jpg");
  });

  it("rejects non-array genres, whitespace-only titles, and impossible calendar dates", () => {
    expect(importItemSchema.safeParse({ ...validItem, genres: { malicious: true } }).success).toBe(
      false,
    );
    expect(importItemSchema.safeParse({ ...validItem, title: "   " }).success).toBe(false);
    expect(importItemSchema.safeParse({ ...validItem, source_id: "../603" }).success).toBe(false);

    expect(
      importEntrySchema.safeParse({
        id: "550e8400-e29b-41d4-a716-446655440001",
        media_item_id: validItem.id,
        watched_on: "2026-02-30",
      }).success,
    ).toBe(false);
    expect(
      importEntrySchema.safeParse({
        id: "550e8400-e29b-41d4-a716-446655440001",
        media_item_id: validItem.id,
        watched_on: "2024-02-29",
      }).success,
    ).toBe(true);
  });

  it("deduplicates duplicate logical items in payload, preserves pipe-containing entry keys, and clamps episodes_watched", async () => {
    const upsertedBatches: unknown[] = [];
    const insertedEntries: unknown[] = [];

    const makeRangeChain = (rows: unknown[]) => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: rows, error: null }),
    });

    let mediaReadCount = 0;
    const mockClient = {
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }),
      },
      from: vi.fn((table: string) => {
        if (table === "media_items") {
          mediaReadCount += 1;
          // 1st call: existing items (empty); 2nd call: upsert; 3rd call: finalItems
          if (mediaReadCount === 1) return makeRangeChain([]);
          if (mediaReadCount === 2) {
            return {
              upsert: vi.fn((batch: unknown[]) => {
                upsertedBatches.push(batch);
                return Promise.resolve({ error: null });
              }),
            };
          }
          return makeRangeChain([
            {
              id: "db-media-1",
              source: "anilist",
              source_id: "1",
              kind: "anime",
            },
          ]);
        }
        if (table === "watch_entries") {
          return {
            ...makeRangeChain([]),
            insert: vi.fn((batch: unknown[]) => {
              insertedEntries.push(batch);
              return Promise.resolve({ error: null });
            }),
          };
        }
        return makeRangeChain([]);
      }),
    };
    mockCreateClient.mockResolvedValueOnce(mockClient);

    const res = await importLibrary(
      {
        items: [
          {
            id: "11111111-1111-4111-8111-111111111111",
            source: "anilist",
            source_id: "1",
            kind: "anime",
            title: "Cowboy Bebop",
            episode_count: 26,
            episodes_watched: 999,
            status: "watched",
            updated_at: "2026-01-01T00:00:00Z",
          },
          {
            id: "22222222-2222-4222-8222-222222222222",
            source: "anilist",
            source_id: "1",
            kind: "anime",
            title: "Cowboy Bebop",
            episode_count: 26,
            episodes_watched: 50,
            status: "watched",
            updated_at: "2026-02-01T00:00:00Z",
          },
        ],
        entries: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            media_item_id: "11111111-1111-4111-8111-111111111111",
            watched_on: "2026-03-01",
            platform: "Netflix|HD",
            notes: "Note",
          },
          {
            id: "44444444-4444-4444-8444-444444444444",
            media_item_id: "22222222-2222-4222-8222-222222222222",
            watched_on: "2026-03-01",
            platform: "Netflix",
            notes: "HD|Note",
          },
        ],
      },
      { dryRun: false, policy: "merge" },
    );

    expect(res).toEqual({
      ok: true,
      data: {
        newItems: 1,
        mergedItems: 0,
        skippedItems: 1,
        newEntries: 2,
        duplicateEntries: 0,
        warnings: 0,
      },
    });
    expect(upsertedBatches).toHaveLength(1);
    const batch = upsertedBatches[0] as Array<{ episodes_watched: number }>;
    expect(batch).toHaveLength(1);
    expect(batch[0]?.episodes_watched).toBe(26);
    expect((insertedEntries[0] as unknown[]).length).toBe(2);
  });
});

describe("auth origin, redirect & schema hardening", () => {
  it("blocks host-header injection and spoofed localhost prefixes in resolveOriginFromHeaders", () => {
    expect(
      resolveOriginFromHeaders(
        new Headers({ "x-forwarded-host": "evil.com/phish?x=1" }),
        "https://mylist.app",
      ),
    ).toBe("https://mylist.app");
    expect(
      resolveOriginFromHeaders(
        new Headers({ "x-forwarded-host": "evil.com@mylist.app" }),
        "https://mylist.app",
      ),
    ).toBe("https://mylist.app");
    expect(
      resolveOriginFromHeaders(new Headers({ host: "localhost.evil.com" }), "https://mylist.app"),
    ).toBe("https://localhost.evil.com");
  });

  it("blocks path normalization and control-char open redirects in sanitizeInternalNextPath", () => {
    expect(sanitizeInternalNextPath("/foo/..//evil.com")).toBe("/library");
    expect(sanitizeInternalNextPath("/\t/evil.com")).toBe("/library");
    expect(sanitizeInternalNextPath("/library\r\nLocation: https://evil.com")).toBe("/library");
    expect(sanitizeInternalNextPath("/library/123?tab=notes#top")).toBe(
      "/library/123?tab=notes#top",
    );
  });

  it("rejects oversized or open-redirect Google OAuth state cookies", () => {
    const evilCookie = Buffer.from(
      JSON.stringify({
        state: "a".repeat(24),
        codeVerifier: "b".repeat(40),
        rawNonce: "c".repeat(24),
        next: "//evil.com/steal",
      }),
      "utf8",
    ).toString("base64url");
    expect(decodeGoogleOAuthCookie(evilCookie)).toBeNull();
    expect(decodeGoogleOAuthCookie("A".repeat(5000))).toBeNull();
  });

  it("rejects whitespace-only displayName in registerSchema and handles changePassword errors cleanly", async () => {
    expect(
      registerSchema.safeParse({
        email: "user@example.com",
        password: "validpassword",
        displayName: "   ",
      }).success,
    ).toBe(false);

    mockCreateClient.mockRejectedValueOnce(new Error("supabase connection reset"));
    const res = await changePassword({
      currentPassword: "oldpassword1",
      newPassword: "newpassword2",
      confirmPassword: "newpassword2",
    });
    expect(res).toEqual({ ok: false, errorKey: "unexpectedError" });
  });
});

describe("notifications SSRF, open redirect, RLS, and cron auth hardening", () => {
  beforeEach(() => {
    mockServerEnv.CRON_SECRET = undefined;
    mockSendNotification.mockClear();
  });

  afterEach(() => {
    mockServerEnv.CRON_SECRET = undefined;
  });

  it("blocks SSRF push endpoints (http, localhost, private/metadata IPs, creds, non-FQDN)", () => {
    expect(isSafePushEndpoint("https://fcm.googleapis.com/fcm/send/abc-123")).toBe(true);
    expect(isSafePushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/xyz")).toBe(true);

    expect(isSafePushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isSafePushEndpoint("http://127.0.0.1:8080/hook")).toBe(false);
    expect(isSafePushEndpoint("https://169.254.169.254/latest/meta-data/")).toBe(false);
    expect(isSafePushEndpoint("https://10.0.0.1/internal")).toBe(false);
    expect(isSafePushEndpoint("https://192.168.1.50/hook")).toBe(false);
    expect(isSafePushEndpoint("https://[::1]/hook")).toBe(false);
    expect(isSafePushEndpoint("https://localhost/hook")).toBe(false);
    expect(isSafePushEndpoint("https://service.internal/hook")).toBe(false);
    expect(isSafePushEndpoint("https://2130706433/hook")).toBe(false);
    expect(isSafePushEndpoint("https://user:pass@fcm.googleapis.com/send")).toBe(false);
  });

  it("validates and sanitizes notification click-through paths", () => {
    expect(isSafeNotificationPath("/library/123?view=seasons#top")).toBe(true);
    expect(isSafeNotificationPath("https://evil.com")).toBe(false);
    expect(isSafeNotificationPath("//evil.com")).toBe(false);
    expect(isSafeNotificationPath("/\\evil.com")).toBe(false);
    expect(isSafeNotificationPath("/foo/..//evil.com")).toBe(false);
    expect(isSafeNotificationPath("javascript:alert(1)")).toBe(false);

    expect(sanitizeNotificationPath("https://evil.com")).toBe("/library");
    expect(sanitizeNotificationPath("/stats")).toBe("/stats");
  });

  it("uses delete+insert instead of upsert in subscribeToPush and rejects unsafe endpoints", async () => {
    const rejected = await subscribeToPush({
      endpoint: "http://169.254.169.254/latest/meta-data/",
      p256dh: "key",
      auth: "auth",
    });
    expect(rejected).toEqual({ ok: false, error: "Datos inválidos" });

    const ops: string[] = [];
    mockCreateClient.mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }),
      },
      from: vi.fn(() => ({
        delete: vi.fn(() => {
          ops.push("delete");
          return {
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockResolvedValue({ error: null }),
            }),
          };
        }),
        insert: vi.fn(() => {
          ops.push("insert");
          return Promise.resolve({ error: null });
        }),
      })),
    });

    const okRes = await subscribeToPush({
      endpoint: "https://fcm.googleapis.com/fcm/send/token-1",
      p256dh: "p256dh-val",
      auth: "auth-val",
    });
    expect(okRes).toEqual({ ok: true });
    expect(ops).toEqual(["delete", "insert"]);
  });

  it("rejects external notification URLs in broadcast/schedule actions and sanitizes legacy DB rows on dispatch", async () => {
    const broadcastErr = await broadcastPushToAll({
      title: "Hello",
      body: "World",
      url: "https://evil.com/phish",
    });
    expect(broadcastErr).toEqual({ ok: false, error: "Datos inválidos" });

    const scheduleErr = await createScheduledNotification({
      title: "Hello",
      body: "World",
      url: "//evil.com",
      scheduledFor: "2030-01-01T12:00:00.000Z",
      target: "self",
    });
    expect(scheduleErr).toEqual({ ok: false, error: "Datos inválidos" });

    const dueRow = {
      id: "notif-1",
      title: "Reminder",
      body: "Check out",
      url: "https://evil.com/steal",
      target_user_id: "user-1",
    };

    mockCreateServiceRoleClient.mockImplementation(() => ({
      from: vi.fn((table: string) => {
        if (table === "scheduled_notifications") {
          return {
            select: vi.fn().mockReturnThis(),
            is: vi.fn().mockReturnThis(),
            lte: vi.fn().mockReturnThis(),
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({ data: [dueRow], error: null }),
            update: vi.fn((patch: Record<string, unknown>) => {
              if ("sent_at" in patch) {
                return {
                  eq: vi.fn().mockReturnValue({
                    is: vi.fn().mockReturnValue({
                      select: vi.fn().mockReturnValue({
                        maybeSingle: vi.fn().mockResolvedValue({ data: { id: "notif-1" } }),
                      }),
                    }),
                  }),
                };
              }
              return { eq: vi.fn().mockResolvedValue({ error: null }) };
            }),
          };
        }
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockResolvedValue({
            data: [
              {
                id: "sub-1",
                endpoint: "https://fcm.googleapis.com/fcm/send/1",
                p256dh: "k",
                auth: "a",
              },
            ],
            error: null,
          }),
        };
      }),
    }));

    const summary = await dispatchDueNotifications();
    expect(summary.processed).toBe(1);
    expect(summary.sent).toBe(1);
    const sentPayload = JSON.parse(String(mockSendNotification.mock.calls[0]?.[1])) as {
      url: string;
    };
    expect(sentPayload.url).toBe("/library");
  });

  it("verifies CRON_SECRET in constant time and shields internal job failures", async () => {
    const handler = withCronAuth(async () => ({ count: 5 }));

    const res503 = await handler(new Request("https://mylist.app/api/cron/notifications"));
    expect(res503.status).toBe(503);

    mockServerEnv.CRON_SECRET = "super-secret-cron-token-1234";
    const res401 = await handler(
      new Request("https://mylist.app/api/cron/notifications", {
        headers: { authorization: "Bearer wrong" },
      }),
    );
    expect(res401.status).toBe(401);

    const res200 = await handler(
      new Request("https://mylist.app/api/cron/notifications", {
        headers: { authorization: "Bearer super-secret-cron-token-1234" },
      }),
    );
    expect(res200.status).toBe(200);
    expect(await res200.json()).toEqual({ ok: true, count: 5 });

    const failingHandler = withCronAuth(async () => {
      throw new Error("db password leaked in error");
    });
    const res500 = await failingHandler(
      new Request("https://mylist.app/api/cron/notifications", {
        headers: { authorization: "Bearer super-secret-cron-token-1234" },
      }),
    );
    expect(res500.status).toBe(500);
    expect(await res500.json()).toEqual({ ok: false, error: "Internal error" });
  });
});

describe("profile & admin upload magic-bytes, auth ordering, and query hardening", () => {
  it("verifies binary magic bytes for JPEG, PNG, and WebP and rejects spoofed HTML/SVG blobs", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(matchesImageHeader(jpeg, "image/jpeg")).toBe(true);
    expect(matchesImageHeader(jpeg, "image/png")).toBe(false);
    expect(matchesImageHeader(png, "image/png")).toBe(true);
    expect(matchesImageHeader(webp, "image/webp")).toBe(true);

    const spoofed = new Blob(["<svg onload=alert(1)>"], { type: "image/webp" });
    expect(await matchesImageMagicBytes(spoofed, "image/webp")).toBe(false);
    expect(await matchesImageMagicBytes(new Blob([], { type: "image/png" }), "image/png")).toBe(
      false,
    );
  });

  it("rejects spoofed avatar/badge-icon uploads and invalid setProfilePublic inputs", async () => {
    mockCreateClient.mockResolvedValueOnce({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    });
    const avatarForm = new FormData();
    avatarForm.set("file", new Blob(["<html>xss</html>"], { type: "image/png" }));
    expect(await uploadAvatar(avatarForm)).toEqual({ ok: false, error: "Datos inválidos" });

    expect(await setProfilePublic("yes" as unknown as boolean)).toEqual({
      ok: false,
      errorKey: "failed",
    });

    mockCreateClient.mockResolvedValueOnce({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "admin-1" } } }) },
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: { is_admin: true } }),
      })),
    });
    const badgeForm = new FormData();
    badgeForm.set("file", new Blob(["<script>alert(1)</script>"], { type: "image/webp" }));
    expect(await uploadBadgeIcon("valid_badge", badgeForm)).toEqual({
      ok: false,
      error: "Datos inválidos",
    });
  });

  it("guards getSeriesSeasonsForBadge against path traversal, escapes LIKE wildcards, and checks admin/row existence", async () => {
    const adminMock = {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "admin-1" } } }) },
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: { is_admin: true } }),
      })),
    };
    mockCreateClient.mockResolvedValueOnce(adminMock);
    const seasons = await getSeriesSeasonsForBadge("1399/credits?api_key=leak");
    expect(seasons).toEqual({ title: null, seasons: [] });
    expect(mockGetTmdbTvSummary).not.toHaveBeenCalled();

    let ilikePattern = "";
    mockCreateClient.mockResolvedValueOnce(adminMock);
    mockCreateServiceRoleClient.mockReturnValueOnce({
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        ilike: vi.fn((_col: string, pattern: string) => {
          ilikePattern = pattern;
          return {
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          };
        }),
      })),
    });
    await searchUsersForGrant("100%_test\\");
    expect(ilikePattern).toBe("%100\\%\\_test\\\\%");

    mockCreateClient.mockResolvedValueOnce(adminMock);
    mockCreateServiceRoleClient.mockReturnValueOnce({
      from: vi.fn(() => ({
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
    });
    expect(await setListOfficial("550e8400-e29b-41d4-a716-446655440000", true)).toEqual({
      ok: false,
      error: "Datos inválidos",
    });

    mockCreateClient.mockResolvedValueOnce({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: { is_admin: false } }),
      })),
    });
    expect(await getBadgesForAdmin()).toEqual([]);
  });
});

describe("title-comments & chat authorization and soft-delete hardening", () => {
  it("rejects non-numeric sourceId and whitespace-only comment bodies", () => {
    expect(
      titleRefSchema.safeParse({ source: "tmdb", sourceId: "../etc/passwd", kind: "movie" })
        .success,
    ).toBe(false);
    expect(
      commentCreateSchema.safeParse({
        source: "tmdb",
        sourceId: "603",
        kind: "movie",
        body: "   \n\t  ",
      }).success,
    ).toBe(false);
    expect(
      commentEditSchema.safeParse({
        commentId: "550e8400-e29b-41d4-a716-446655440000",
        body: "   ",
      }).success,
    ).toBe(false);
  });

  it("filters soft-deleted comments and fails explicitly on 0-row edit/delete mutations", async () => {
    let deletedAtFilterCalled = false;
    mockCreateClient.mockResolvedValueOnce({
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn((col: string, val: unknown) => {
          if (col === "deleted_at" && val === null) deletedAtFilterCalled = true;
          return {
            order: vi.fn().mockReturnThis(),
            limit: vi.fn().mockResolvedValue({ data: [], error: null }),
          };
        }),
      })),
    });
    await listCommentsByTitle({ source: "tmdb", sourceId: "603", kind: "movie" });
    expect(deletedAtFilterCalled).toBe(true);

    mockCreateClient.mockResolvedValueOnce({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
      from: vi.fn(() => ({
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
    });
    expect(
      await editComment({
        commentId: "550e8400-e29b-41d4-a716-446655440000",
        body: "Updated",
      }),
    ).toEqual({ ok: false, error: "Datos inválidos" });

    mockCreateClient.mockResolvedValueOnce({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
      from: vi.fn(() => ({
        delete: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
    });
    expect(await deleteComment("550e8400-e29b-41d4-a716-446655440000")).toEqual({
      ok: false,
      error: "Datos inválidos",
    });

    mockCreateClient.mockResolvedValueOnce({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
      from: vi.fn(() => ({
        delete: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
    });
    expect(await deleteChatMessage("550e8400-e29b-41d4-a716-446655440000")).toEqual({
      ok: false,
      error: "No tienes permisos",
    });
  });
});
