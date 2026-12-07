"use client";

import { CheckCircle2Icon, StarIcon } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import { cn } from "@/lib/utils";
import type { FilmographyWork } from "../types";

type FilterKey = "all" | "watched" | "inLibrary" | "unseen";

/**
 * Interactive filterable poster grid for a person's or studio's filmography,
 * highlighting titles already saved or marked as watched in the user's library.
 */
export function CreditEntityGrid({ works }: { works: FilmographyWork[] }) {
  const t = useTranslations();
  const [filter, setFilter] = useState<FilterKey>("all");

  const counts = useMemo(() => {
    let watched = 0;
    let inLibrary = 0;
    let unseen = 0;
    for (const w of works) {
      if (w.libraryItem) {
        inLibrary += 1;
        if (w.libraryItem.status === "watched") watched += 1;
      } else {
        unseen += 1;
      }
    }
    return { all: works.length, watched, inLibrary, unseen };
  }, [works]);

  const filtered = useMemo(() => {
    switch (filter) {
      case "watched":
        return works.filter((w) => w.libraryItem?.status === "watched");
      case "inLibrary":
        return works.filter((w) => w.libraryItem !== null);
      case "unseen":
        return works.filter((w) => w.libraryItem === null);
      default:
        return works;
    }
  }, [works, filter]);

  const tabs: Array<{ key: FilterKey; label: string; count: number }> = [
    { key: "all", label: t("credits.filters.all"), count: counts.all },
    { key: "watched", label: t("credits.filters.watched"), count: counts.watched },
    { key: "inLibrary", label: t("credits.filters.inLibrary"), count: counts.inLibrary },
    { key: "unseen", label: t("credits.filters.unseen"), count: counts.unseen },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{t("credits.filmographyTitle")}</h2>
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
              >
                <span>{tab.label}</span>
                <span
                  className={cn(
                    "tabular-nums",
                    active ? "text-primary-foreground/85" : "text-muted-foreground/80",
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card/50 px-6 py-12 text-center text-sm text-muted-foreground">
          {t("credits.emptyFilter")}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {filtered.map((work) => {
            const posterSrc = normalizePosterSrc(work.posterUrl);
            const status = work.libraryItem?.status ?? null;
            return (
              <Link
                key={work.key}
                href={work.href}
                className="group flex flex-col gap-2 rounded-xl transition-transform hover:-translate-y-0.5"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border bg-muted shadow-sm">
                  {posterSrc ? (
                    <Image
                      src={posterSrc}
                      alt={work.title}
                      fill
                      sizes="(min-width: 1280px) 180px, (min-width: 768px) 22vw, 45vw"
                      unoptimized={!isNextImageOptimizable(posterSrc)}
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-2 text-center text-xs text-muted-foreground">
                      {t("common.noPoster")}
                    </div>
                  )}

                  {status ? (
                    <span
                      className={cn(
                        "absolute top-2 left-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold shadow-sm backdrop-blur-sm",
                        status === "watched"
                          ? "bg-emerald-600/90 text-white"
                          : status === "watching"
                            ? "bg-primary/90 text-primary-foreground"
                            : "bg-background/90 text-foreground",
                      )}
                    >
                      {status === "watched" ? (
                        <CheckCircle2Icon className="size-3" aria-hidden />
                      ) : null}
                      {t(`statuses.${status}`)}
                    </span>
                  ) : null}

                  {work.score ? (
                    <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums backdrop-blur-xs">
                      <StarIcon className="size-3 fill-amber-400 text-amber-400" aria-hidden />
                      {work.score}
                    </span>
                  ) : null}
                </div>

                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="line-clamp-2 text-sm font-medium leading-snug group-hover:text-primary">
                    {work.title}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">
                      {t(`kinds.${work.kind}`)}
                    </Badge>
                    {work.year ? <span>{work.year}</span> : null}
                  </div>
                  {work.role ? (
                    <span className="line-clamp-1 text-xs text-muted-foreground/85">
                      {work.role}
                    </span>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
