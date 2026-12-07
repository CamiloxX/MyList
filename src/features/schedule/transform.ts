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
  const parts = dateKey.split("-").map((n) => Number.parseInt(n, 10));
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (y === undefined || m === undefined || d === undefined) return dateKey;
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return dateKey;
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Formats an AniList fuzzy startDate (`{ year, month, day }`) into `YYYY-MM-DD`
 * when all three components are present.
 */
export function formatFuzzyStartDate(
  startDate:
    | { year?: number | null; month?: number | null; day?: number | null }
    | null
    | undefined,
): string | null {
  if (!startDate?.year || !startDate.month || !startDate.day) return null;
  const month = String(startDate.month).padStart(2, "0");
  const day = String(startDate.day).padStart(2, "0");
  return `${startDate.year}-${month}-${day}`;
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
  const safeBucket = Math.max(60, Math.floor(bucketSeconds));
  const nowSec = Math.floor(now.getTime() / 1000);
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
  const concurrency = Math.max(1, Math.min(Math.floor(limit), items.length));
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
