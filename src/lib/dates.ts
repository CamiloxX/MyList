import { format, parse } from "date-fns";
import { enUS, es } from "date-fns/locale";

type SupportedLocale = "es" | "en";

const BOGOTA_DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function dfnsLocale(locale: SupportedLocale | string | undefined) {
  return locale === "en" ? enUS : es;
}

/** Build a local midnight Date safely even for years < 100 (avoids 1900+y quirk). */
function localCalendarDate(year: number, monthIndex: number, day: number): Date {
  const date = new Date(2000, 0, 1, 12, 0, 0, 0);
  date.setFullYear(year, monthIndex, day);
  date.setHours(0, 0, 0, 0);
  return date;
}

/**
 * Validates that `value` is a strict `YYYY-MM-DD` calendar date (rejecting
 * rollovers like `"2026-02-29"` or `"2026-04-31"` while accepting `"2024-02-29"`).
 */
export function isValidIsoCalendarDate(value: string | undefined | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number.parseInt(value.slice(0, 4), 10);
  const month = Number.parseInt(value.slice(5, 7), 10);
  const day = Number.parseInt(value.slice(8, 10), 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day
  );
}

/** Today as `YYYY-MM-DD` in the local timezone. */
export function todayIso(): string {
  return format(new Date(), "yyyy-MM-dd");
}

/** Current year-month as `YYYY-MM`. */
export function currentYearMonth(): string {
  return format(new Date(), "yyyy-MM");
}

/** Today as `YYYY-MM-DD` in `America/Bogota` wall-clock time (server-safe). */
export function bogotaDateIso(now: Date = new Date()): string {
  return BOGOTA_DATE_FORMATTER.format(now);
}

/** Current year-month (`YYYY-MM`) in `America/Bogota` wall-clock time. */
export function bogotaYearMonth(now: Date = new Date()): string {
  return bogotaDateIso(now).slice(0, 7);
}

/** Current 4-digit year in `America/Bogota` wall-clock time. */
export function bogotaYear(now: Date = new Date()): number {
  return Number.parseInt(bogotaDateIso(now).slice(0, 4), 10);
}

/** Validate and parse a `YYYY-MM` string, returning null if invalid. */
export function parseYearMonth(value: string | undefined | null): Date | null {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return null;
  const year = Number.parseInt(value.slice(0, 4), 10);
  const month = Number.parseInt(value.slice(5, 7), 10);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }
  const parsed = localCalendarDate(year, month - 1, 1);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Get the first day (inclusive) and last day (exclusive) of a year-month. */
export function yearMonthRange(value: string): { start: string; endExclusive: string } | null {
  const date = parseYearMonth(value);
  if (!date) return null;
  const year = date.getFullYear();
  const month = date.getMonth();
  const nextMonth = month === 11 ? 0 : month + 1;
  const nextYear = month === 11 ? year + 1 : year;
  return {
    start: `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-01`,
    endExclusive: `${String(nextYear).padStart(4, "0")}-${String(nextMonth + 1).padStart(2, "0")}-01`,
  };
}

/** Pretty month label localized, e.g. "Mayo 2026" / "May 2026". */
export function formatYearMonth(value: string, locale?: string): string {
  const date = parseYearMonth(value);
  if (!date) return value;
  const label = format(date, "MMMM yyyy", { locale: dfnsLocale(locale) });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Shift a year-month by N months (positive or negative). */
export function shiftYearMonth(value: string, deltaMonths: number): string {
  if (!Number.isFinite(deltaMonths)) return value;
  const date = parseYearMonth(value);
  if (!date) return value;
  const next = localCalendarDate(date.getFullYear(), date.getMonth() + Math.trunc(deltaMonths), 1);
  if (Number.isNaN(next.getTime())) return value;
  return `${String(next.getFullYear()).padStart(4, "0")}-${String(next.getMonth() + 1).padStart(2, "0")}`;
}

/** Format a `YYYY-MM-DD` watched_on date, localized per locale. */
export function formatWatchedOn(value: string, locale?: string): string {
  if (!isValidIsoCalendarDate(value)) return value;
  try {
    const date = parse(value, "yyyy-MM-dd", new Date(2000, 0, 1, 12, 0, 0, 0));
    if (Number.isNaN(date.getTime())) return value;
    const pattern = locale === "en" ? "EEE MMM d yyyy" : "EEE d 'de' MMM yyyy";
    const label = format(date, pattern, { locale: dfnsLocale(locale) });
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch {
    return value;
  }
}

/** Current year as a 4-digit string, e.g. "2026". */
export function currentYear(): string {
  return format(new Date(), "yyyy");
}

/** Validate a year string (must be a 4-digit integer between 1900 and 2200). */
export function parseYear(value: string | undefined | null): number | null {
  if (!value || !/^\d{4}$/.test(value)) return null;
  const year = Number.parseInt(value, 10);
  if (year < 1900 || year > 2200) return null;
  return year;
}

/** First day (inclusive) and last day (exclusive) of a year as ISO dates. */
export function yearRange(year: number): { start: string; endExclusive: string } {
  const safeYear = Number.isFinite(year) ? Math.trunc(year) : bogotaYear();
  return {
    start: `${String(safeYear).padStart(4, "0")}-01-01`,
    endExclusive: `${String(safeYear + 1).padStart(4, "0")}-01-01`,
  };
}

/** Localized full month label by index 0-11. */
export function monthNameByIndex(index: number, locale?: string): string {
  if (!Number.isInteger(index) || index < 0 || index > 11) return "";
  const date = new Date(2000, index, 1);
  const label = format(date, "MMMM", { locale: dfnsLocale(locale) });
  return label.charAt(0).toUpperCase() + label.slice(1);
}
