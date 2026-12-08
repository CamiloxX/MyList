"use client";

import { CheckIcon, ChevronDownIcon, PlusIcon } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import { useNotifyBadges } from "@/features/badges/notify";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import type { SeasonEpisodeItem } from "@/lib/tmdb/tv";
import { cn } from "@/lib/utils";
import { loadSeasonEpisodesAction, setTvSeasonEpisodeProgress } from "../actions";
import { EpisodeGuideList } from "./episode-guide-list";

const EPISODE_SKELETON_KEYS = ["e1", "e2", "e3"] as const;

type SeasonEpisodeAccordionProps = {
  mediaItemId?: string;
  tvId: string;
  seasonNumber: number;
  name: string;
  posterUrl: string | null;
  airYear: string | null;
  episodeCount: number;
  initialWatchedCount: number;
  readOnly?: boolean;
};

/**
 * Interactive season row inside `SeasonsCollapsible`. Supports quick whole-season
 * toggling, lazy-loading episode stills/synopses on expand, and marking watched
 * up to any episode in the season.
 */
export function SeasonEpisodeAccordion({
  mediaItemId,
  tvId,
  seasonNumber,
  name,
  posterUrl,
  airYear,
  episodeCount,
  initialWatchedCount,
  readOnly = false,
}: SeasonEpisodeAccordionProps) {
  const t = useTranslations("library");
  const notifyBadges = useNotifyBadges();
  const [optimisticWatched, setOptimisticWatched] = useOptimistic(initialWatchedCount);
  const [isPending, startTransition] = useTransition();
  const [expanded, setExpanded] = useState(false);
  const [episodesState, setEpisodesState] = useState<null | "loading" | SeasonEpisodeItem[]>(null);

  const posterSrc = normalizePosterSrc(posterUrl);
  const isComplete = episodeCount > 0 ? optimisticWatched >= episodeCount : optimisticWatched > 0;
  const pct =
    episodeCount > 0 ? Math.min(100, Math.round((optimisticWatched / episodeCount) * 100)) : 0;

  const handleToggleExpand = () => {
    if (!expanded && episodesState === null) {
      setExpanded(true);
      setEpisodesState("loading");
      void loadSeasonEpisodesAction({ tvId, seasonNumber })
        .then((res) => {
          if (!res.ok) {
            toast.error(res.error);
            setEpisodesState(null);
            setExpanded(false);
            return;
          }
          setEpisodesState(res.data);
        })
        .catch(() => {
          setEpisodesState(null);
          setExpanded(false);
        });
      return;
    }
    setExpanded((prev) => !prev);
  };

  const handleSelectProgress = (nextWatchedCount: number) => {
    if (readOnly || !mediaItemId) return;
    const effectiveTotal =
      episodeCount > 0
        ? episodeCount
        : Array.isArray(episodesState)
          ? episodesState.length
          : Math.max(nextWatchedCount, optimisticWatched);
    const clamped =
      effectiveTotal > 0 ? Math.min(Math.max(0, nextWatchedCount), effectiveTotal) : 0;

    startTransition(async () => {
      setOptimisticWatched(clamped);
      const result = await setTvSeasonEpisodeProgress({
        mediaItemId,
        seasonNumber,
        watchedCount: clamped,
        seasonTotalEpisodes: effectiveTotal,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.newBadges?.length) notifyBadges(result.newBadges);
    });
  };

  return (
    <li className="overflow-hidden rounded-xl border bg-background shadow-sm">
      <div className="flex flex-wrap items-center gap-3 p-3">
        <div className="relative aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-md bg-muted">
          {posterSrc ? (
            <Image
              src={posterSrc}
              alt=""
              fill
              sizes="48px"
              unoptimized={!isNextImageOptimizable(posterSrc)}
              className="object-cover"
            />
          ) : null}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="truncate text-sm font-medium">{name}</span>
          <span className="text-xs text-muted-foreground tabular-nums">
            {!readOnly && episodeCount > 0
              ? t("episodeGuide.seasonProgress", {
                  watched: optimisticWatched,
                  total: episodeCount,
                })
              : t("seasons.episodeCount", { count: episodeCount })}
            {airYear ? ` · ${airYear}` : ""}
          </span>
          {!readOnly && episodeCount > 0 ? (
            <div className="h-1.5 w-full max-w-[180px] overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-emerald-500 transition-[width] duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
          ) : null}
        </div>

        <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-1.5 sm:w-auto sm:shrink-0">
          {!readOnly && mediaItemId && episodeCount > 0 ? (
            <button
              type="button"
              onClick={() => handleSelectProgress(isComplete ? 0 : episodeCount)}
              disabled={isPending}
              aria-pressed={isComplete}
              aria-label={isComplete ? t("seasons.unmarkWatched") : t("seasons.markWatched")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-all",
                isComplete
                  ? "border-transparent bg-emerald-500 text-white shadow-sm hover:bg-emerald-600"
                  : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
                isPending && "opacity-70",
              )}
            >
              {isComplete ? (
                <CheckIcon className="size-3.5" aria-hidden />
              ) : (
                <PlusIcon className="size-3.5" aria-hidden />
              )}
              <span>{isComplete ? t("seasons.watched") : t("seasons.markWatched")}</span>
            </button>
          ) : null}

          {episodeCount > 0 ? (
            <button
              type="button"
              onClick={handleToggleExpand}
              aria-expanded={expanded}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              <span>
                {expanded ? t("episodeGuide.hideEpisodes") : t("episodeGuide.viewEpisodes")}
              </span>
              <ChevronDownIcon
                className={cn("size-3.5 transition-transform", expanded && "rotate-180")}
                aria-hidden
              />
            </button>
          ) : null}
        </div>
      </div>

      {expanded ? (
        <div className="border-t bg-muted/20 p-2.5 sm:p-3">
          {episodesState === "loading" ? (
            <div
              role="status"
              aria-label={t("episodeGuide.loadingEpisodes")}
              className="flex flex-col gap-2.5"
            >
              {EPISODE_SKELETON_KEYS.map((key) => (
                <div key={key} className="flex items-start gap-3 rounded-xl border bg-card p-2.5">
                  <Skeleton className="aspect-video w-24 shrink-0 rounded-lg sm:w-28" />
                  <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-4 w-44 max-w-full" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                </div>
              ))}
            </div>
          ) : Array.isArray(episodesState) && episodesState.length > 0 ? (
            <EpisodeGuideList
              episodes={episodesState}
              watchedCount={optimisticWatched}
              readOnly={readOnly}
              isPending={isPending}
              onSelectProgress={handleSelectProgress}
            />
          ) : (
            <p className="py-3 text-center text-xs text-muted-foreground">
              {t("episodeGuide.noEpisodesFound")}
            </p>
          )}
        </div>
      ) : null}
    </li>
  );
}
