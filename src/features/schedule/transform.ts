import { isValidIsoCalendarDate } from "@/lib/dates";
import type { ScheduleDayBucket, ScheduleItem } from "./types";

const BOGOTA_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Converts a Date into `YYYY-MM-DD` in `America/Bogota` timezone. */
export function bogotaDateKey(date: Date): string {
  return BOGOTA_FORMATTER.format(date);
}

/** Adds `deltaDays` to an ISO `YYYY-MM-DD` calendar date via UTC arithmetic. */
export function addDaysToIsoDate(dateKey: string, deltaDays: number): string {
  if (!isValidIsoCalendarDate(dateKey) || !Number.isFinite(deltaDays)) return dateKey;
  const year = Number.parseInt(dateKey.slice(0, 4), 10);
  const month = Number.parseInt(dateKey.slice(5, 7), 10);
  const day = Number.parseInt(dateKey.slice(8, 10), 10);
  const shifted = new Date(Date.UTC(year, month - 1, day + Math.trunc(deltaDays)));
  if (Number.isNaN(shifted.getTime())) return dateKey;
  const outYear = String(shifted.getUTCFullYear()).padStart(4, "0");
  const outMonth = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const outDay = String(shifted.getUTCDate()).padStart(2, "0");
  return `${outYear}-${outMonth}-${outDay}`;
}

/**
 * Formats an AniList fuzzy startDate (`{ year, month, day }`) into `YYYY-MM-DD`
 * when all three components form a real calendar date.
 */
export function formatFuzzyStartDate(
  startDate:
    | { year?: number | null; month?: number | null; day?: number | null }
    | null
    | undefined,
): string | null {
  if (!startDate?.year || !startDate.month || !startDate.day) return null;
  if (
    !Number.isInteger(startDate.year) ||
    !Number.isInteger(startDate.month) ||
    !Number.isInteger(startDate.day)
  ) {
    return null;
  }
  const candidate = `${String(startDate.year).padStart(4, "0")}-${String(startDate.month).padStart(2, "0")}-${String(startDate.day).padStart(2, "0")}`;
  return isValidIsoCalendarDate(candidate) ? candidate : null;
}

function compareItemsChronologically(a: ScheduleItem, b: ScheduleItem): number {
  if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
  if (a.hasExactTime !== b.hasExactTime) return a.hasExactTime ? -1 : 1;
  if (a.airDateIso !== b.airDateIso) return a.airDateIso.localeCompare(b.airDateIso);
  return a.title.localeCompare(b.title);
}

/**
 * Groups upcoming schedule items into a rolling 7-day window starting on `todayKey`
 * (`dayOffset` 0..6) plus an ordered `upcomingLater` list for releases beyond day 6.
 */
export function bucketScheduleItems(
  items: ReadonlyArray<ScheduleItem>,
  todayKey: string,
): {
  weekDays: ScheduleDayBucket[];
  upcomingLater: ScheduleItem[];
} {
  const weekDays: ScheduleDayBucket[] = [];
  const byDate = new Map<string, ScheduleItem[]>();

  for (let offset = 0; offset < 7; offset += 1) {
    const key = addDaysToIsoDate(todayKey, offset);
    const bucket: ScheduleItem[] = [];
    byDate.set(key, bucket);
    weekDays.push({ dateKey: key, dayOffset: offset, items: bucket });
  }

  const endKey = addDaysToIsoDate(todayKey, 6);
  const upcomingLater: ScheduleItem[] = [];

  for (const item of items) {
    if (!isValidIsoCalendarDate(item.dateKey)) continue;
    if (item.dateKey < todayKey) continue;
    if (item.dateKey <= endKey) {
      const target = byDate.get(item.dateKey);
      if (target) target.push(item);
    } else {
      upcomingLater.push(item);
    }
  }

  for (const day of weekDays) {
    day.items.sort(compareItemsChronologically);
  }
  upcomingLater.sort(compareItemsChronologically);

  return { weekDays, upcomingLater };
}

/**
 * Aligns the AniList airing-schedule query window (`fromUnix`, `toUnix`) to a
 * fixed time bucket (default 30 min) so GraphQL request variables stay stable
 * across requests and hit Next.js Data Cache.
 */
export function computeAiringWindowUnix(
  now: Date,
  bucketSeconds = 1800,
): { fromUnix: number; toUnix: number } {
  const safeMs = Number.isNaN(now.getTime()) ? Date.now() : now.getTime();
  const safeBucketInput = Number.isFinite(bucketSeconds) ? bucketSeconds : 1800;
  const safeBucket = Math.max(60, Math.floor(safeBucketInput));
  const nowSec = Math.floor(safeMs / 1000);
  const bucketedNow = Math.floor(nowSec / safeBucket) * safeBucket;
  const fromUnix = bucketedNow - 3600;
  return { fromUnix, toUnix: fromUnix + 7 * 86400 };
}

/**
 * Maps `items` through an async `worker` with at most `limit` operations in
 * flight concurrently, preserving input index ordering in the returned array.
 */
export async function mapWithConcurrency<T, R>(
  items: ReadonlyArray<T>,
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const finiteLimit = Number.isFinite(limit) ? Math.floor(limit) : 1;
  const concurrency = Math.max(1, Math.min(finiteLimit, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      const item = items[current];
      if (item === undefined) continue;
      results[current] = await worker(item, current);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
  return results;
}
