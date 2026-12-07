"use client";

import {
  CheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  StarIcon,
} from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import type { SeasonEpisodeItem } from "@/lib/tmdb/tv";
import { cn } from "@/lib/utils";

type EpisodeGuideListProps = {
  episodes: ReadonlyArray<SeasonEpisodeItem>;
  watchedCount: number;
  readOnly?: boolean;
  isPending?: boolean;
  onSelectProgress?: (nextWatchedCount: number) => void;
};

/**
 * Renders individual episode cards with 16:9 thumbnails, runtime/air-date/score
 * metadata, anti-spoiler synopsis reveal, and one-tap "watched up to here"
 * progress actions.
 */
export function EpisodeGuideList({
  episodes,
  watchedCount,
  readOnly = false,
  isPending = false,
  onSelectProgress,
}: EpisodeGuideListProps) {
  const t = useTranslations("library.episodeGuide");
  const [revealedSet, setRevealedSet] = useState<Set<number>>(() => new Set());

  const toggleReveal = (epNum: number) => {
    setRevealedSet((prev) => {
      const next = new Set(prev);
      if (next.has(epNum)) next.delete(epNum);
      else next.add(epNum);
      return next;
    });
  };

  return (
    <ul className="flex flex-col gap-2.5">
      {episodes.map((ep) => {
        const isWatched = !readOnly && ep.episodeNumber <= watchedCount;
        const isBoundary = !readOnly && ep.episodeNumber === watchedCount;
        const thumbSrc = normalizePosterSrc(ep.thumbnailUrl);
        const displayTitle =
          ep.title.trim() || t("episodeFallbackTitle", { number: ep.episodeNumber });
        const showOverview =
          Boolean(ep.overview) && (isWatched || revealedSet.has(ep.episodeNumber));

        return (
          <li
            key={ep.episodeNumber}
            className={cn(
              "flex min-w-0 flex-col gap-2.5 rounded-xl border p-2.5 transition-colors sm:flex-row sm:items-start sm:gap-3",
              isWatched ? "border-emerald-500/25 bg-emerald-500/[0.04]" : "bg-card/60",
            )}
          >
            <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:gap-3">
              <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg border bg-muted sm:w-28">
                {thumbSrc ? (
                  <Image
                    src={thumbSrc}
                    alt={displayTitle}
                    fill
                    sizes="(min-width: 640px) 112px, 96px"
                    unoptimized={!isNextImageOptimizable(thumbSrc)}
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-muted-foreground tabular-nums">
                    E{ep.episodeNumber}
                  </div>
                )}

                {isWatched ? (
                  <span
                    aria-hidden
                    className="absolute top-1 left-1 flex size-5 items-center justify-center rounded-full bg-emerald-600 text-white shadow-xs"
                  >
                    <CheckIcon className="size-3" />
                  </span>
                ) : null}
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <Badge
                    variant="secondary"
                    className="h-5 shrink-0 px-1.5 text-[11px] tabular-nums"
                  >
                    E{ep.episodeNumber}
                  </Badge>
                  <span className="min-w-0 truncate text-sm font-medium leading-snug">
                    {displayTitle}
                  </span>
                  {ep.watchUrl ? (
                    <a
                      href={ep.watchUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={t("watchOnSite")}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md px-1 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10"
                    >
                      <ExternalLinkIcon className="size-3" aria-hidden />
                    </a>
                  ) : null}
                </div>

                {ep.airDate || ep.runtimeMinutes || ep.score || ep.site ? (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                    {ep.airDate ? <span>{ep.airDate}</span> : null}
                    {ep.runtimeMinutes ? (
                      <span className="inline-flex items-center gap-1">
                        <ClockIcon className="size-3" aria-hidden />
                        {t("minutesShort", { minutes: ep.runtimeMinutes })}
                      </span>
                    ) : null}
                    {ep.score ? (
                      <span className="inline-flex items-center gap-0.5">
                        <StarIcon className="size-3 fill-amber-400 text-amber-400" aria-hidden />
                        {ep.score}
                      </span>
                    ) : null}
                    {ep.site ? <span>{ep.site}</span> : null}
                  </div>
                ) : null}

                {ep.overview ? (
                  showOverview ? (
                    <div className="mt-0.5 flex flex-col items-start gap-1">
                      <p className="text-xs leading-relaxed text-muted-foreground">{ep.overview}</p>
                      {!isWatched ? (
                        <button
                          type="button"
                          onClick={() => toggleReveal(ep.episodeNumber)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                        >
                          <EyeOffIcon className="size-3" aria-hidden />
                          {t("hideSynopsis")}
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleReveal(ep.episodeNumber)}
                      className="mt-0.5 inline-flex w-fit items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                      <EyeIcon className="size-3" aria-hidden />
                      {t("revealSynopsis")}
                    </button>
                  )
                ) : null}
              </div>
            </div>

            {!readOnly && onSelectProgress ? (
              <div className="flex shrink-0 items-center justify-end sm:self-center">
                {isBoundary ? (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => onSelectProgress(ep.episodeNumber - 1)}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-medium text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <CheckIcon className="size-3.5" aria-hidden />
                    {t("watched")}
                  </button>
                ) : isWatched ? (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => onSelectProgress(ep.episodeNumber)}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300 disabled:opacity-60"
                  >
                    <CheckIcon className="size-3.5" aria-hidden />
                    {t("watched")}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => onSelectProgress(ep.episodeNumber)}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-primary disabled:opacity-60"
                  >
                    <CheckIcon className="size-3.5" aria-hidden />
                    {t("markUpToHere")}
                  </button>
                )}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
