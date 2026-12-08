import "server-only";

import { bogotaDateIso, isValidIsoCalendarDate, yearMonthRange, yearRange } from "@/lib/dates";
import { genreLabel } from "@/lib/genres";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";

/**
 * Injected Supabase client — the authed cookie client OR the service-role
 * client (structurally identical). The `*ForUser` cores accept one so the
 * public profile page can run the same aggregates for an arbitrary user via
 * service-role; that path MUST pass an explicit userId (RLS is bypassed there).
 */
type StatsClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Stand-in user id for the no-session case (unreachable in practice — stats
 * pages are auth-gated). A syntactically valid uuid that matches no row, so the
 * authed wrappers degrade to empty results instead of querying without a filter.
 */
const NIL_UUID = "00000000-0000-0000-0000-000000000000";

type MediaKind = "movie" | "tv" | "anime";

/**
 * Conservative watch-time estimate in minutes: positive finite runtimes are used
 * as-is; zero, negative, or missing runtimes fall back to 22 min for TV/anime
 * episodes and 0 for movies.
 */
export function estimateEntryMinutes(kind: MediaKind, runtimeMinutes: number | null): number {
  if (typeof runtimeMinutes === "number" && Number.isFinite(runtimeMinutes) && runtimeMinutes > 0) {
    return runtimeMinutes;
  }
  return kind === "tv" || kind === "anime" ? 22 : 0;
}

function minutesToHours(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.round((minutes / 60) * 10) / 10;
}

export type MonthEntry = {
  id: string;
  watched_on: string;
  rating: number | null;
  platform: string | null;
  notes: string | null;
  media_item_id: string;
  title: string;
  poster_url: string | null;
  kind: MediaKind;
  year: number | null;
  runtime_minutes: number | null;
};

export type MonthSummary = {
  yearMonth: string;
  totalEntries: number;
  totalHours: number;
  entriesByDate: Map<string, MonthEntry[]>;
};

/**
 * Fetch all watch_entries within a given year-month (YYYY-MM) for the current user,
 * joined with the parent media_item for display.
 */
export async function getMonthEntries(yearMonth: string): Promise<MonthSummary | null> {
  const range = yearMonthRange(yearMonth);
  if (!range) return null;

  const supabase = await createClient();
  type MonthRow = {
    id: string;
    watched_on: string;
    rating: number | null;
    platform: string | null;
    notes: string | null;
    media_item_id: string;
    media_items: {
      title: string;
      poster_url: string | null;
      kind: MediaKind;
      year: number | null;
      runtime_minutes: number | null;
    };
  };

  let rows: MonthRow[];
  try {
    rows = await fetchAllRows<MonthRow>(
      (from, to) =>
        supabase
          .from("watch_entries")
          .select(
            `id, watched_on, rating, platform, notes, media_item_id,
             media_items!inner ( title, poster_url, kind, year, runtime_minutes )`,
          )
          .gte("watched_on", range.start)
          .lt("watched_on", range.endExclusive)
          .order("watched_on", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to) as unknown as PromiseLike<{
          data: MonthRow[] | null;
          error: { message: string } | null;
        }>,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Error cargando vista mensual: ${message}`);
  }

  const entries: MonthEntry[] = rows.map((row) => ({
    id: row.id,
    watched_on: row.watched_on,
    rating: row.rating,
    platform: row.platform,
    notes: row.notes,
    media_item_id: row.media_item_id,
    title: row.media_items.title,
    poster_url: row.media_items.poster_url,
    kind: row.media_items.kind,
    year: row.media_items.year,
    runtime_minutes: row.media_items.runtime_minutes,
  }));

  const entriesByDate = new Map<string, MonthEntry[]>();
  let totalMinutes = 0;
  for (const entry of entries) {
    const bucket = entriesByDate.get(entry.watched_on);
    if (bucket) {
      bucket.push(entry);
    } else {
      entriesByDate.set(entry.watched_on, [entry]);
    }
    totalMinutes += estimateEntryMinutes(entry.kind, entry.runtime_minutes);
  }

  return {
    yearMonth,
    totalEntries: entries.length,
    totalHours: minutesToHours(totalMinutes),
    entriesByDate,
  };
}

export type YearMonthSummary = {
  monthIndex: number; // 0-11
  yearMonth: string;
  totalEntries: number;
  totalHours: number;
};

export type YearSummary = {
  year: number;
  totalEntries: number;
  totalHours: number;
  months: YearMonthSummary[];
};

/**
 * Aggregate the user's watch_entries for an entire year, bucketed by month.
 * Drains all matching rows safely past PostgREST's 1000-row cap.
 */
export async function getYearSummary(year: number): Promise<YearSummary> {
  const safeYear = Number.isInteger(year) ? year : Number.parseInt(bogotaDateIso().slice(0, 4), 10);
  const range = yearRange(safeYear);

  const supabase = await createClient();
  type YearRow = {
    id: string;
    watched_on: string;
    media_items: {
      kind: MediaKind;
      runtime_minutes: number | null;
    };
  };

  let rows: YearRow[];
  try {
    rows = await fetchAllRows<YearRow>(
      (from, to) =>
        supabase
          .from("watch_entries")
          .select(
            `id, watched_on,
             media_items!inner ( kind, runtime_minutes )`,
          )
          .gte("watched_on", range.start)
          .lt("watched_on", range.endExclusive)
          .order("watched_on", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: YearRow[] | null;
          error: { message: string } | null;
        }>,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Error cargando vista anual: ${message}`);
  }

  const monthBuckets: Array<{ totalEntries: number; totalMinutes: number }> = Array.from(
    { length: 12 },
    () => ({ totalEntries: 0, totalMinutes: 0 }),
  );
  let totalEntries = 0;
  let totalMinutes = 0;

  for (const row of rows) {
    if (!isValidIsoCalendarDate(row.watched_on)) continue;
    const month = Number.parseInt(row.watched_on.slice(5, 7), 10) - 1;
    if (!Number.isInteger(month) || month < 0 || month > 11) continue;

    const minutes = estimateEntryMinutes(row.media_items.kind, row.media_items.runtime_minutes);

    const bucket = monthBuckets[month];
    if (!bucket) continue;
    bucket.totalEntries += 1;
    bucket.totalMinutes += minutes;
    totalEntries += 1;
    totalMinutes += minutes;
  }

  const yearPrefix = String(safeYear).padStart(4, "0");
  const months: YearMonthSummary[] = monthBuckets.map((bucket, monthIndex) => ({
    monthIndex,
    yearMonth: `${yearPrefix}-${String(monthIndex + 1).padStart(2, "0")}`,
    totalEntries: bucket.totalEntries,
    totalHours: minutesToHours(bucket.totalMinutes),
  }));

  return {
    year: safeYear,
    totalEntries,
    totalHours: minutesToHours(totalMinutes),
    months,
  };
}

export type KindHours = {
  movie: number;
  tv: number;
  anime: number;
};

export type UserOverview = {
  totalEntries: number;
  totalHours: number;
  hoursByKind: KindHours;
};

export type TopRatedItem = {
  id: string;
  title: string;
  poster_url: string | null;
  kind: MediaKind;
  year: number | null;
  bestRating: number;
};

export type OverviewRow = {
  media_items: {
    kind: MediaKind;
    runtime_minutes: number | null;
  };
};

/** Pure aggregator for overall view counts and estimated hours by kind. */
export function aggregateOverviewFromRows(rows: ReadonlyArray<OverviewRow>): UserOverview {
  const minutesByKind: KindHours = { movie: 0, tv: 0, anime: 0 };
  let totalEntries = 0;
  let totalMinutes = 0;

  for (const row of rows) {
    const { kind, runtime_minutes } = row.media_items;
    const minutes = estimateEntryMinutes(kind, runtime_minutes);
    minutesByKind[kind] += minutes;
    totalEntries += 1;
    totalMinutes += minutes;
  }

  return {
    totalEntries,
    totalHours: minutesToHours(totalMinutes),
    hoursByKind: {
      movie: minutesToHours(minutesByKind.movie),
      tv: minutesToHours(minutesByKind.tv),
      anime: minutesToHours(minutesByKind.anime),
    },
  };
}

/**
 * Aggregate the current user's overall stats: total views, total estimated
 * hours, and hours by media kind. Drains all rows safely via fetchAllRows.
 */
export async function getUserOverviewForUser(
  client: StatsClient,
  userId: string,
): Promise<UserOverview> {
  type Row = OverviewRow & { id: string };
  let rows: Row[];
  try {
    rows = await fetchAllRows<Row>(
      (from, to) =>
        client
          .from("watch_entries")
          .select(`id, watched_on, media_items!inner ( kind, runtime_minutes )`)
          .eq("user_id", userId)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: Row[] | null;
          error: { message: string } | null;
        }>,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Error cargando overview: ${message}`);
  }

  return aggregateOverviewFromRows(rows);
}

/** Authed wrapper: overall stats for the current user. */
export async function getUserOverview(): Promise<UserOverview> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return getUserOverviewForUser(supabase, user?.id ?? NIL_UUID);
}

// ===========================================================================
// Activity heatmap + viewing streak
// ===========================================================================

export type HeatmapDay = { date: string; count: number };

export type ActivityStats = {
  /** Chronological days covering the grid window, 7 per week starting Sunday. */
  days: HeatmapDay[];
  /** Highest single-day count in the window (for color scaling/labels). */
  maxCount: number;
  /** Days with at least one entry inside the grid window. */
  activeDays: number;
  /** Consecutive days up to today (or yesterday) with an entry. */
  currentStreak: number;
  /** Longest run of consecutive days across the user's whole history. */
  longestStreak: number;
};

const HEATMAP_WEEKS = 53;

/** Shifts a YYYY-MM-DD string by `delta` days using UTC math (DST-safe). */
function shiftDay(iso: string, delta: number): string {
  if (!isValidIsoCalendarDate(iso) || !Number.isFinite(delta)) return iso;
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  d.setUTCDate(d.getUTCDate() + Math.trunc(delta));
  return d.toISOString().slice(0, 10);
}

function buildHeatmap(
  counts: Map<string, number>,
  today: string,
): { days: HeatmapDay[]; maxCount: number; activeDays: number } {
  // Anchor the last column to the Saturday of the current week so every column
  // is a full Sun→Sat stripe, then walk back HEATMAP_WEEKS weeks.
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0=Sun … 6=Sat
  const end = shiftDay(today, 6 - dow);
  const totalDays = HEATMAP_WEEKS * 7;
  const start = shiftDay(end, -(totalDays - 1));

  const days: HeatmapDay[] = [];
  let maxCount = 0;
  let activeDays = 0;
  for (let i = 0; i < totalDays; i++) {
    const date = shiftDay(start, i);
    const count = counts.get(date) ?? 0;
    if (count > maxCount) maxCount = count;
    if (count > 0) activeDays += 1;
    days.push({ date, count });
  }
  return { days, maxCount, activeDays };
}

/** Exported for the Wrapped feature (longest run bounded to a single year). */
export function computeStreaks(
  dates: Set<string>,
  today: string,
): { current: number; longest: number } {
  const validDates = new Set<string>();
  for (const d of dates) {
    if (isValidIsoCalendarDate(d)) validDates.add(d);
  }
  if (validDates.size === 0) return { current: 0, longest: 0 };

  const sorted = [...validDates].sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (prev && curr && shiftDay(prev, 1) === curr) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
  }

  if (!isValidIsoCalendarDate(today)) {
    return { current: 0, longest };
  }

  // The current streak stays "alive" if the user watched today or yesterday.
  let cursor = today;
  if (!validDates.has(cursor)) {
    cursor = shiftDay(today, -1);
    if (!validDates.has(cursor)) return { current: 0, longest };
  }
  let current = 0;
  while (validDates.has(cursor)) {
    current += 1;
    cursor = shiftDay(cursor, -1);
  }
  return { current, longest };
}

/** Pure aggregator for heatmap + streaks from watch dates and visit dates. */
export function aggregateActivityStats(
  watchedDates: ReadonlyArray<string>,
  visitDates: ReadonlyArray<string>,
  today: string = bogotaDateIso(),
): ActivityStats {
  const counts = new Map<string, number>();
  for (const watchedOn of watchedDates) {
    if (!isValidIsoCalendarDate(watchedOn)) continue;
    counts.set(watchedOn, (counts.get(watchedOn) ?? 0) + 1);
  }

  const grid = buildHeatmap(counts, today);

  // Streak = days watched ∪ days the app was opened.
  const streakDates = new Set<string>(counts.keys());
  for (const activeOn of visitDates) {
    if (isValidIsoCalendarDate(activeOn)) streakDates.add(activeOn);
  }
  const { current, longest } = computeStreaks(streakDates, today);

  return {
    days: grid.days,
    maxCount: grid.maxCount,
    activeDays: grid.activeDays,
    currentStreak: current,
    longestStreak: longest,
  };
}

/**
 * Computes the GitHub-style activity heatmap (last ~12 months) from the user's
 * watch_entries, and the "usage" streak from the union of days they logged a
 * view OR opened the app (user_activity). Heatmap stays view-based (it shows
 * what was watched); the streak counts showing up.
 */
export async function getActivityStatsForUser(
  client: StatsClient,
  userId: string,
): Promise<ActivityStats> {
  type EntryRow = { id: string; watched_on: string };
  type VisitRow = { active_on: string };

  let entryRows: EntryRow[];
  let visitRows: VisitRow[];
  try {
    [entryRows, visitRows] = await Promise.all([
      fetchAllRows<EntryRow>(
        (from, to) =>
          client
            .from("watch_entries")
            .select("id, watched_on")
            .eq("user_id", userId)
            .order("id", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: EntryRow[] | null;
            error: { message: string } | null;
          }>,
      ),
      fetchAllRows<VisitRow>(
        (from, to) =>
          client
            .from("user_activity")
            .select("active_on")
            .eq("user_id", userId)
            .order("active_on", { ascending: true })
            .range(from, to) as unknown as PromiseLike<{
            data: VisitRow[] | null;
            error: { message: string } | null;
          }>,
      ),
    ]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Error cargando actividad: ${message}`);
  }

  return aggregateActivityStats(
    entryRows.map((r) => r.watched_on),
    visitRows.map((r) => r.active_on),
    bogotaDateIso(),
  );
}

/** Authed wrapper: activity heatmap + streaks for the current user. */
export async function getActivityStats(): Promise<ActivityStats> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return getActivityStatsForUser(supabase, user?.id ?? NIL_UUID);
}

// ===========================================================================
// Top genres + decade distribution (across watched titles)
// ===========================================================================

export type GenreCount = { name: string; count: number };
export type DecadeCount = { decade: number; count: number };
export type LibraryBreakdown = { topGenres: GenreCount[]; decades: DecadeCount[] };

/**
 * Aggregates the user's *watched* titles (media_items with at least one
 * watch_entry) into top genres and a release-decade distribution. Genres are
 * localized via the shared genre map; unknown values are skipped/fall back.
 */
export async function getLibraryBreakdownForUser(
  client: StatsClient,
  userId: string,
  locale: "es" | "en",
  genresLimit = 8,
): Promise<LibraryBreakdown> {
  type BreakdownRow = {
    id: string;
    genres: unknown;
    year: number | null;
  };
  let rows: BreakdownRow[];
  try {
    rows = await fetchAllRows<BreakdownRow>(
      (from, to) =>
        client
          .from("media_items")
          .select("id, genres, year, watch_entries!inner ( id )")
          .eq("user_id", userId)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: BreakdownRow[] | null;
          error: { message: string } | null;
        }>,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Error cargando desglose: ${message}`);
  }

  const genreCounts = new Map<string, number>();
  const decadeCounts = new Map<number, number>();

  for (const row of rows) {
    const genres = Array.isArray(row.genres) ? (row.genres as Array<string | number>) : [];
    // Dedupe per title so a title counts once toward each of its genres.
    const seen = new Set<string>();
    for (const raw of genres) {
      const label = genreLabel(raw, locale);
      if (!label || seen.has(label)) continue;
      seen.add(label);
      genreCounts.set(label, (genreCounts.get(label) ?? 0) + 1);
    }
    if (
      typeof row.year === "number" &&
      Number.isFinite(row.year) &&
      row.year >= 1880 &&
      row.year <= 2200
    ) {
      const decade = Math.floor(row.year / 10) * 10;
      decadeCounts.set(decade, (decadeCounts.get(decade) ?? 0) + 1);
    }
  }

  const safeLimit = Number.isFinite(genresLimit) ? Math.max(0, Math.trunc(genresLimit)) : 8;
  const topGenres = [...genreCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, safeLimit);
  const decades = [...decadeCounts.entries()]
    .map(([decade, count]) => ({ decade, count }))
    .sort((a, b) => a.decade - b.decade);

  return { topGenres, decades };
}

/** Authed wrapper: genre + decade breakdown for the current user. */
export async function getLibraryBreakdown(
  locale: "es" | "en",
  genresLimit = 8,
): Promise<LibraryBreakdown> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return getLibraryBreakdownForUser(supabase, user?.id ?? NIL_UUID, locale, genresLimit);
}

export type RatedEntryRow = {
  rating: number | null;
  media_items: {
    id: string;
    title: string;
    poster_url: string | null;
    kind: MediaKind;
    year: number | null;
  };
};

/** Pure aggregator for top-N rated media items by highest watch_entry rating. */
export function aggregateTopRatedFromRows(
  rows: ReadonlyArray<RatedEntryRow>,
  limit = 5,
): TopRatedItem[] {
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 5;
  if (safeLimit === 0) return [];

  const byMediaId = new Map<string, TopRatedItem>();
  for (const row of rows) {
    if (row.rating === null || !Number.isFinite(row.rating)) continue;
    const media = row.media_items;
    const existing = byMediaId.get(media.id);
    if (!existing || row.rating > existing.bestRating) {
      byMediaId.set(media.id, {
        id: media.id,
        title: media.title,
        poster_url: media.poster_url,
        kind: media.kind,
        year: media.year,
        bestRating: row.rating,
      });
    }
  }

  return [...byMediaId.values()]
    .sort((a, b) => b.bestRating - a.bestRating || a.title.localeCompare(b.title))
    .slice(0, safeLimit);
}

/**
 * Returns the user's top-N media_items by their best watch_entry rating.
 * Items without any rating are excluded.
 */
export async function getTopRatedMediaForUser(
  client: StatsClient,
  userId: string,
  limit = 5,
): Promise<TopRatedItem[]> {
  type Row = RatedEntryRow & { id: string };
  let rows: Row[];
  try {
    rows = await fetchAllRows<Row>(
      (from, to) =>
        client
          .from("watch_entries")
          .select(`id, rating, media_items!inner ( id, title, poster_url, kind, year )`)
          .eq("user_id", userId)
          .not("rating", "is", null)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: Row[] | null;
          error: { message: string } | null;
        }>,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Error cargando top rated: ${message}`);
  }

  return aggregateTopRatedFromRows(rows, limit);
}

// ===========================================================================
// Year-over-year comparison
// ===========================================================================

export type YearlyStat = {
  year: number;
  totalEntries: number;
  totalHours: number;
  hoursByKind: KindHours;
  dominantGenre: string | null;
};

export type YearlyEntryRow = {
  watched_on: string;
  media_items: {
    kind: MediaKind;
    runtime_minutes: number | null;
    genres: unknown;
  };
};

/** Pure aggregator for year-over-year viewing comparison. */
export function aggregateYearlyStatsFromRows(
  rows: ReadonlyArray<YearlyEntryRow>,
  locale: "es" | "en",
): YearlyStat[] {
  type Bucket = {
    totalEntries: number;
    totalMinutes: number;
    minutesByKind: KindHours;
    genreCounts: Map<string, number>;
  };
  const buckets = new Map<number, Bucket>();

  for (const row of rows) {
    if (!isValidIsoCalendarDate(row.watched_on)) continue;
    const year = Number.parseInt(row.watched_on.slice(0, 4), 10);
    if (!Number.isInteger(year)) continue;
    const media = row.media_items;
    const minutes = estimateEntryMinutes(media.kind, media.runtime_minutes);

    let bucket = buckets.get(year);
    if (!bucket) {
      bucket = {
        totalEntries: 0,
        totalMinutes: 0,
        minutesByKind: { movie: 0, tv: 0, anime: 0 },
        genreCounts: new Map(),
      };
      buckets.set(year, bucket);
    }
    bucket.totalEntries += 1;
    bucket.totalMinutes += minutes;
    bucket.minutesByKind[media.kind] += minutes;

    const genres = Array.isArray(media.genres) ? (media.genres as Array<string | number>) : [];
    const seen = new Set<string>();
    for (const raw of genres) {
      const label = genreLabel(raw, locale);
      if (!label || seen.has(label)) continue;
      seen.add(label);
      bucket.genreCounts.set(label, (bucket.genreCounts.get(label) ?? 0) + 1);
    }
  }

  return [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, bucket]) => ({
      year,
      totalEntries: bucket.totalEntries,
      totalHours: minutesToHours(bucket.totalMinutes),
      hoursByKind: {
        movie: minutesToHours(bucket.minutesByKind.movie),
        tv: minutesToHours(bucket.minutesByKind.tv),
        anime: minutesToHours(bucket.minutesByKind.anime),
      },
      dominantGenre:
        [...bucket.genreCounts.entries()].sort(
          (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
        )[0]?.[0] ?? null,
    }));
}

/**
 * Buckets the user's entire watch history by calendar year. Paginates with a
 * stable (watched_on, id) order so rows sharing a date never duplicate/skip.
 */
export async function getYearlyStatsForUser(
  client: StatsClient,
  userId: string,
  locale: "es" | "en",
): Promise<YearlyStat[]> {
  type Row = YearlyEntryRow & { id: string };
  const rows = await fetchAllRows<Row>(
    (from, to) =>
      client
        .from("watch_entries")
        .select(`id, watched_on, media_items!inner ( kind, runtime_minutes, genres )`)
        .eq("user_id", userId)
        .order("watched_on", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: Row[] | null;
        error: { message: string } | null;
      }>,
  );

  return aggregateYearlyStatsFromRows(rows, locale);
}

/** Authed wrapper: year-over-year stats for the current user. */
export async function getYearlyStats(locale: "es" | "en"): Promise<YearlyStat[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return getYearlyStatsForUser(supabase, user?.id ?? NIL_UUID, locale);
}

/** Authed wrapper: top titles of a year for the current user. */
export async function getTopOfYear(year: number, limit = 5): Promise<TopRatedItem[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return getTopOfYearForUser(supabase, user?.id ?? NIL_UUID, year, limit);
}

/** Authed wrapper: top-rated titles for the current user. */
export async function getTopRatedMedia(limit = 5): Promise<TopRatedItem[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return getTopRatedMediaForUser(supabase, user?.id ?? NIL_UUID, limit);
}

/**
 * Returns the user's top-N media_items watched in a given year, ranked by
 * best rating from watch_entries inside that year.
 */
export async function getTopOfYearForUser(
  client: StatsClient,
  userId: string,
  year: number,
  limit = 5,
): Promise<TopRatedItem[]> {
  const range = yearRange(year);
  type Row = RatedEntryRow & { id: string };
  let rows: Row[];
  try {
    rows = await fetchAllRows<Row>(
      (from, to) =>
        client
          .from("watch_entries")
          .select(`id, rating, media_items!inner ( id, title, poster_url, kind, year )`)
          .eq("user_id", userId)
          .gte("watched_on", range.start)
          .lt("watched_on", range.endExclusive)
          .not("rating", "is", null)
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: Row[] | null;
          error: { message: string } | null;
        }>,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Error cargando top del año: ${message}`);
  }

  return aggregateTopRatedFromRows(rows, limit);
}

// ===========================================================================
// Consolidated /stats page loader (single auth check + single watch_entries pass)
// ===========================================================================

export type StatsPageData = {
  overview: UserOverview;
  topRated: TopRatedItem[];
  topOfYear: TopRatedItem[];
  activity: ActivityStats;
  breakdown: LibraryBreakdown;
  yearly: YearlyStat[];
};

export type StatsHistoryRow = {
  watched_on: string;
  rating: number | null;
  media_items: {
    id: string;
    title: string;
    poster_url: string | null;
    kind: MediaKind;
    year: number | null;
    runtime_minutes: number | null;
    genres: unknown;
  };
};

/**
 * Computes overview, topRated, topOfYear, activity, and yearly stats in a
 * single pass over the user's watch_entries + visit dates.
 */
export function buildStatsAggregatesFromHistory(input: {
  entries: ReadonlyArray<StatsHistoryRow>;
  visitDates: ReadonlyArray<string>;
  year: number;
  locale: "es" | "en";
  today?: string;
  topLimit?: number;
}): Omit<StatsPageData, "breakdown"> {
  const topLimit = input.topLimit ?? 5;
  const range = yearRange(input.year);
  const yearEntries = input.entries.filter(
    (e) => e.watched_on >= range.start && e.watched_on < range.endExclusive,
  );

  return {
    overview: aggregateOverviewFromRows(input.entries),
    topRated: aggregateTopRatedFromRows(input.entries, topLimit),
    topOfYear: aggregateTopRatedFromRows(yearEntries, topLimit),
    activity: aggregateActivityStats(
      input.entries.map((e) => e.watched_on),
      input.visitDates,
      input.today ?? bogotaDateIso(),
    ),
    yearly: aggregateYearlyStatsFromRows(input.entries, input.locale),
  };
}

/**
 * Loads all data for `/stats` using ONE auth check and 3 parallel queries
 * (instead of 5 auth calls + 7 queries over the same `watch_entries` table).
 */
export async function getStatsPageData(year: number, locale: "es" | "en"): Promise<StatsPageData> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user?.id ?? NIL_UUID;

  type HistoryRow = StatsHistoryRow & { id: string };
  type VisitRow = { active_on: string };

  const [entries, visits, breakdown] = await Promise.all([
    fetchAllRows<HistoryRow>(
      (from, to) =>
        supabase
          .from("watch_entries")
          .select(
            `id, watched_on, rating,
             media_items!inner ( id, title, poster_url, kind, year, runtime_minutes, genres )`,
          )
          .eq("user_id", userId)
          .order("watched_on", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: HistoryRow[] | null;
          error: { message: string } | null;
        }>,
    ),
    fetchAllRows<VisitRow>(
      (from, to) =>
        supabase
          .from("user_activity")
          .select("active_on")
          .eq("user_id", userId)
          .order("active_on", { ascending: true })
          .range(from, to) as unknown as PromiseLike<{
          data: VisitRow[] | null;
          error: { message: string } | null;
        }>,
    ),
    getLibraryBreakdownForUser(supabase, userId, locale),
  ]);

  const aggregates = buildStatsAggregatesFromHistory({
    entries,
    visitDates: visits.map((v) => v.active_on),
    year,
    locale,
  });

  return { ...aggregates, breakdown };
}
