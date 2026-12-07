"use client";

import { CalendarClockIcon, CalendarIcon, ClockIcon, CompassIcon } from "lucide-react";
import Image from "next/image";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import { cn } from "@/lib/utils";
import type { ScheduleDayBucket, ScheduleItem, WeeklyScheduleData } from "../types";

type KindFilter = "all" | "tv" | "anime" | "movie";

function dateFromKey(dateKey: string): Date {
  return new Date(`${dateKey}T12:00:00-05:00`);
}

function filterByKind(
  items: ReadonlyArray<ScheduleItem>,
  kindFilter: KindFilter,
): ReadonlyArray<ScheduleItem> {
  return kindFilter === "all" ? items : items.filter((item) => item.kind === kindFilter);
}

function ScheduleCard({ item }: { item: ScheduleItem }) {
  const t = useTranslations();
  const format = useFormatter();
  const posterSrc = normalizePosterSrc(item.posterUrl);

  const badgeLabel =
    item.kind === "movie"
      ? t("schedule.moviePremiere")
      : item.kind === "tv" && item.seasonNumber != null && item.episodeNumber != null
        ? t("schedule.tvEpisodeCode", {
            season: item.seasonNumber,
            episode: item.episodeNumber,
          })
        : item.episodeNumber != null
          ? t("schedule.animeEpisodeCode", { episode: item.episodeNumber })
          : t(`kinds.${item.kind}`);

  const timeLabel = item.hasExactTime
    ? format.dateTime(new Date(item.airDateIso), {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "America/Bogota",
      })
    : t("schedule.tbaTime");

  return (
    <Link
      href={item.href}
      className="group flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-3 shadow-xs transition-colors hover:border-primary/45 hover:bg-accent/50"
    >
      <div className="relative aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-lg bg-muted">
        {posterSrc ? (
          <Image
            src={posterSrc}
            alt={item.title}
            fill
            sizes="48px"
            unoptimized={!isNextImageOptimizable(posterSrc)}
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : null}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="h-5 px-2 text-[11px] font-semibold">
            {badgeLabel}
          </Badge>
          <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-normal">
            {t(`kinds.${item.kind}`)}
          </Badge>
          {item.inLibraryStatus ? (
            <Badge
              variant="secondary"
              className="h-5 border-transparent bg-primary/12 px-2 text-[10px] font-medium text-primary"
            >
              {t(`statuses.${item.inLibraryStatus}`)}
            </Badge>
          ) : null}
        </div>

        <span className="truncate text-sm font-semibold group-hover:text-primary">
          {item.title}
        </span>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <ClockIcon className="size-3" aria-hidden />
            {timeLabel}
          </span>
          {item.episodeName ? <span className="truncate">· {item.episodeName}</span> : null}
        </div>
      </div>
    </Link>
  );
}

function DaySectionHeading({ dateKey, dayOffset }: { dateKey: string; dayOffset: number }) {
  const t = useTranslations("schedule");
  const format = useFormatter();
  const dateObj = dateFromKey(dateKey);
  const fullDate = format.dateTime(dateObj, {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "America/Bogota",
  });
  const label =
    dayOffset === 0
      ? `${t("today")} · ${fullDate}`
      : dayOffset === 1
        ? `${t("tomorrow")} · ${fullDate}`
        : fullDate.charAt(0).toUpperCase() + fullDate.slice(1);

  return (
    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {label}
    </h3>
  );
}

/**
 * Interactive 7-day rolling release agenda showing upcoming episodes & premieres
 * from the user's watchlist alongside trending airing series and anime.
 */
export function ScheduleView({ data }: { data: WeeklyScheduleData }) {
  const t = useTranslations();
  const format = useFormatter();
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [selectedDay, setSelectedDay] = useState<string | "all">("all");

  const filteredMyDays = useMemo(() => {
    return data.myWeekDays
      .map((bucket) => ({ ...bucket, items: filterByKind(bucket.items, kindFilter) }))
      .filter((bucket) => selectedDay === "all" || bucket.dateKey === selectedDay);
  }, [data.myWeekDays, kindFilter, selectedDay]);

  const filteredMyVisibleDays = useMemo(
    () => filteredMyDays.filter((b) => b.items.length > 0),
    [filteredMyDays],
  );

  const filteredLater = useMemo(
    () => (selectedDay === "all" ? filterByKind(data.myUpcomingLater, kindFilter) : []),
    [data.myUpcomingLater, kindFilter, selectedDay],
  );

  const filteredDiscoverDays = useMemo(() => {
    return data.discoverWeekDays
      .map((bucket) => ({ ...bucket, items: filterByKind(bucket.items, kindFilter) }))
      .filter(
        (bucket) =>
          (selectedDay === "all" || bucket.dateKey === selectedDay) && bucket.items.length > 0,
      );
  }, [data.discoverWeekDays, kindFilter, selectedDay]);

  // Day pill totals sum personal + discover counts matching the active kind filter.
  const dayChipTotals = useMemo(() => {
    const totals = new Map<string, number>();
    const addCounts = (buckets: ReadonlyArray<ScheduleDayBucket>) => {
      for (const b of buckets) {
        const count = filterByKind(b.items, kindFilter).length;
        totals.set(b.dateKey, (totals.get(b.dateKey) ?? 0) + count);
      }
    };
    addCounts(data.myWeekDays);
    addCounts(data.discoverWeekDays);
    return totals;
  }, [data.myWeekDays, data.discoverWeekDays, kindFilter]);

  const kindTabs: Array<{ key: KindFilter; label: string }> = [
    { key: "all", label: t("schedule.kinds.all") },
    { key: "tv", label: t("schedule.kinds.tv") },
    { key: "anime", label: t("schedule.kinds.anime") },
    { key: "movie", label: t("schedule.kinds.movie") },
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-2">
            <CalendarClockIcon className="size-6 shrink-0 text-primary" aria-hidden />
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("schedule.title")}</h1>
          </div>
          <p className="text-sm text-muted-foreground">{t("schedule.subtitle")}</p>
        </div>

        <Link
          href="/month"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5 shrink-0")}
        >
          <CalendarIcon className="size-4" aria-hidden />
          {t("schedule.viewMonthHistory")}
        </Link>
      </header>

      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {kindTabs.map((tab) => {
            const active = kindFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setKindFilter(tab.key)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="scrollbar-subtle -mx-1 flex max-w-full gap-2 overflow-x-auto px-1 pb-1">
          <button
            type="button"
            onClick={() => setSelectedDay("all")}
            className={cn(
              "flex shrink-0 flex-col items-center justify-center rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors",
              selectedDay === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card text-foreground hover:bg-accent",
            )}
          >
            <span>{t("schedule.allWeek")}</span>
          </button>

          {data.myWeekDays.map((day) => {
            const active = selectedDay === day.dateKey;
            const dateObj = dateFromKey(day.dateKey);
            const primaryLabel =
              day.dayOffset === 0
                ? t("schedule.today")
                : day.dayOffset === 1
                  ? t("schedule.tomorrow")
                  : format.dateTime(dateObj, { weekday: "short", timeZone: "America/Bogota" });
            const dayNum = format.dateTime(dateObj, {
              day: "numeric",
              month: "short",
              timeZone: "America/Bogota",
            });
            const count = dayChipTotals.get(day.dateKey) ?? 0;

            return (
              <button
                key={day.dateKey}
                type="button"
                onClick={() => setSelectedDay(day.dateKey)}
                className={cn(
                  "flex min-w-[76px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-3 py-2 text-xs transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-accent",
                )}
              >
                <span className="font-semibold capitalize">{primaryLabel}</span>
                <span
                  className={cn(
                    "text-[11px]",
                    active ? "text-primary-foreground/85" : "text-muted-foreground",
                  )}
                >
                  {dayNum}
                </span>
                {count > 0 ? (
                  <span
                    className={cn(
                      "mt-0.5 rounded-full px-1.5 text-[10px] font-bold tabular-nums",
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-primary/15 text-primary",
                    )}
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-semibold tracking-tight">{t("schedule.myScheduleTitle")}</h2>
          <p className="text-xs text-muted-foreground">{t("schedule.myScheduleSubtitle")}</p>
        </div>

        {filteredMyVisibleDays.length > 0 ? (
          <div className="flex flex-col gap-5">
            {filteredMyVisibleDays.map((day) => (
              <div key={day.dateKey} className="flex min-w-0 flex-col gap-2.5">
                <DaySectionHeading dateKey={day.dateKey} dayOffset={day.dayOffset} />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {day.items.map((item) => (
                    <ScheduleCard key={item.key} item={item} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed bg-card/50 p-5">
            <p className="text-sm text-muted-foreground">{t("schedule.myScheduleEmpty")}</p>
            <Link
              href="/discover"
              className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "gap-1.5")}
            >
              <CompassIcon className="size-4" aria-hidden />
              {t("schedule.exploreCta")}
            </Link>
          </div>
        )}

        {filteredLater.length > 0 ? (
          <div className="mt-2 flex min-w-0 flex-col gap-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("schedule.upcomingLaterTitle")}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredLater.map((item) => {
                const dateLabel = format.dateTime(dateFromKey(item.dateKey), {
                  day: "numeric",
                  month: "short",
                  timeZone: "America/Bogota",
                });
                return (
                  <div key={item.key} className="flex min-w-0 flex-col gap-1">
                    <span className="px-1 text-[11px] font-medium text-muted-foreground">
                      {dateLabel}
                    </span>
                    <ScheduleCard item={item} />
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      <section className="flex min-w-0 flex-col gap-4 border-t pt-6">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-lg font-semibold tracking-tight">{t("schedule.discoverTitle")}</h2>
          <p className="text-xs text-muted-foreground">{t("schedule.discoverSubtitle")}</p>
        </div>

        {filteredDiscoverDays.length > 0 ? (
          <div className="flex flex-col gap-5">
            {filteredDiscoverDays.map((day) => (
              <div key={day.dateKey} className="flex min-w-0 flex-col gap-2.5">
                <DaySectionHeading dateKey={day.dateKey} dayOffset={day.dayOffset} />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {day.items.map((item) => (
                    <ScheduleCard key={item.key} item={item} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed bg-card/50 px-5 py-8 text-center text-sm text-muted-foreground">
            {t("schedule.discoverEmpty")}
          </div>
        )}
      </section>
    </div>
  );
}
