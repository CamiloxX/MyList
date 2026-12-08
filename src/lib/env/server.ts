import "server-only";
import { z } from "zod";
import { clientEnv } from "./client";

const schema = z.object({
  // Optional for now: only required for trusted-server admin tasks that bypass RLS.
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  TMDB_API_KEY: z.string().min(1),
  // AniList GraphQL endpoint for anime metadata/search (public, no API key required).
  ANILIST_API_URL: z.string().url().default("https://graphql.anilist.co"),
  // Optional. When present, the Discover feature shows IMDb / Rotten Tomatoes
  // badges on each card. Get a free key at https://www.omdbapi.com/apikey.aspx.
  OMDB_API_KEY: z.string().min(1).optional(),
  // Optional. Forces every protected page to wait N ms before rendering, so
  // the LoadingScreen suspense fallback is actually visible during normal
  // navigation. Useful for demos / design review. Leave blank in production.
  LOADING_DEMO_MS: z.coerce.number().int().min(0).max(10_000).optional(),
  // Web Push private half. All three (public on the client, private + subject
  // on the server) must be set together for push to actually work.
  VAPID_PRIVATE_KEY: z.string().min(1).optional(),
  VAPID_SUBJECT: z
    .string()
    .regex(/^(mailto:|https?:\/\/)/)
    .optional(),
  // Shared secret the scheduled-notifications cron must present in the
  // Authorization header. Optional: without it /api/cron/notifications refuses
  // to run (503), so the endpoint is inert until you wire up the cron.
  CRON_SECRET: z.string().min(16).optional(),
  // Optional. When both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set,
  // signInWithGoogle() runs first-party OAuth on our own domain
  // (/api/auth/google/callback) + supabase.auth.signInWithIdToken so Google's
  // consent screen shows our domain/brand instead of *.supabase.co.
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const parsed = schema.safeParse({
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || undefined,
  TMDB_API_KEY: process.env.TMDB_API_KEY,
  ANILIST_API_URL: process.env.ANILIST_API_URL || undefined,
  OMDB_API_KEY: process.env.OMDB_API_KEY || undefined,
  LOADING_DEMO_MS: process.env.LOADING_DEMO_MS || undefined,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || undefined,
  VAPID_SUBJECT: process.env.VAPID_SUBJECT || undefined,
  CRON_SECRET: process.env.CRON_SECRET || undefined,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID?.trim() || undefined,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET?.trim() || undefined,
  NODE_ENV: process.env.NODE_ENV,
});

if (!parsed.success) {
  throw new Error(`Invalid server env vars: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`);
}

export const serverEnv = {
  ...clientEnv,
  ...parsed.data,
};
export type ServerEnv = typeof serverEnv;
