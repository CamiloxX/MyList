"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import type { Locale } from "@/i18n/routing";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import {
  type ExportFormat,
  type ExportMediaItem,
  type ExportPayload,
  type ExportWatchEntry,
  exportContent,
} from "./format";

export type ExportLibraryResult =
  | {
      ok: true;
      filename: string;
      mimeType: string;
      content: string;
    }
  | { ok: false; error: "notSignedIn" | "queryFailed" };

const exportFormatSchema = z.enum(["json", "csv", "txt"]);

/**
 * Reads every media_item and watch_entry the current user owns (RLS guarantees
 * scope, paginated past PostgREST's 1,000-row cap) and returns the serialized
 * content + filename + mime type so the client can build a Blob and trigger a
 * download.
 *
 * JSON is the recommended format: it's complete and can drive the import
 * feature. CSV is for spreadsheets. TXT is a human-readable inventory.
 */
export async function exportLibrary(format: ExportFormat): Promise<ExportLibraryResult> {
  const parsedFormat = exportFormatSchema.safeParse(format);
  if (!parsedFormat.success) return { ok: false, error: "queryFailed" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "notSignedIn" };

  let items: ExportMediaItem[];
  let entries: ExportWatchEntry[];
  try {
    [items, entries] = await Promise.all([
      fetchAllRows<ExportMediaItem>((from, to) =>
        supabase
          .from("media_items")
          .select(
            "id, source, source_id, kind, title, original_title, year, runtime_minutes, episode_count, episodes_watched, poster_url, status, genres, created_at, updated_at",
          )
          .eq("user_id", user.id)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      ),
      fetchAllRows<ExportWatchEntry>((from, to) =>
        supabase
          .from("watch_entries")
          .select(
            "id, media_item_id, watched_on, rating, platform, season_number, notes, created_at",
          )
          .eq("user_id", user.id)
          .order("watched_on", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      ),
    ]);
  } catch (err) {
    console.warn("[exportLibrary] query error:", err instanceof Error ? err.message : err);
    return { ok: false, error: "queryFailed" };
  }

  const payload: ExportPayload = {
    format_version: 1,
    exported_at: new Date().toISOString(),
    user_email: user.email ?? null,
    items_count: items.length,
    entries_count: entries.length,
    items,
    entries,
  };

  const locale = ((await getLocale()) as Locale) ?? "es";
  const { content, mimeType, extension } = exportContent(
    payload,
    parsedFormat.data,
    locale === "en" ? "en" : "es",
  );

  const today = new Date().toISOString().slice(0, 10);
  const filename = `mylist-export-${today}.${extension}`;

  return { ok: true, filename, mimeType, content };
}
