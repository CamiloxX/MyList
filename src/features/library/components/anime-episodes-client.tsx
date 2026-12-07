"use client";

import { CheckCheckIcon, ChevronDownIcon, ListVideoIcon, MinusIcon, PlusIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNotifyBadges } from "@/features/badges/notify";
import type { SeasonEpisodeItem } from "@/lib/tmdb/tv";
import { cn } from "@/lib/utils";
import { setEpisodesWatched } from "../actions";
import { EpisodeGuideList } from "./episode-guide-list";

type AnimeEpisodesClientProps = {
  mediaItemId?: string;
  total: number | null;
  initialWatched: number;
  episodes: ReadonlyArray<SeasonEpisodeItem>;
  readOnly?: boolean;
};

/**
 * Combines the anime +/-/complete progress controls with an expandable
 * episode guide sharing optimistic progress state so clicking any episode's
 * "watched up to here" button updates the tracker bar in lockstep.
 */
export function AnimeEpisodesClient({
  mediaItemId,
  total,
  initialWatched,
  episodes,
  readOnly = false,
}: AnimeEpisodesClientProps) {
  const t = useTranslations("library");
  const notifyBadges = useNotifyBadges();
  const [optimisticCount, setOptimisticCount] = useOptimistic(initialWatched);
  const [isPending, startTransition] = useTransition();
  const [inputValue, setInputValue] = useState(String(initialWatched));
  const [guideOpen, setGuideOpen] = useState(readOnly && episodes.length <= 12);

  const commit = (count: number) => {
    if (readOnly || !mediaItemId) return;
    const clamped = total != null ? Math.min(Math.max(0, count), total) : Math.max(0, count);
    setInputValue(String(clamped));
    startTransition(async () => {
      setOptimisticCount(clamped);
      const result = await setEpisodesWatched({ mediaItemId, count: clamped });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.newBadges?.length) notifyBadges(result.newBadges);
    });
  };

  const pct = total && total > 0 ? Math.min(100, (optimisticCount / total) * 100) : 0;
  const atStart = optimisticCount <= 0;
  const atEnd = total != null && optimisticCount >= total;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {!readOnly && mediaItemId ? (
        total == null ? (
          <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <h2 className="text-sm font-medium">{t("episodes.title")}</h2>
            <div className="flex items-center gap-2">
              <Input
                type="number"
                min={0}
                inputMode="numeric"
                value={inputValue}
                disabled={isPending}
                onChange={(e) => setInputValue(e.target.value)}
                className="w-24"
                aria-label={t("episodes.episodesWatchedLabel")}
              />
              <span className="text-sm text-muted-foreground">{t("episodes.episodesUnit")}</span>
              <Button
                type="button"
                size="sm"
                className="ml-auto"
                disabled={isPending}
                onClick={() => {
                  const n = Number.parseInt(inputValue, 10);
                  if (Number.isNaN(n) || n < 0) {
                    toast.error(t("episodes.invalid"));
                    return;
                  }
                  commit(n);
                }}
              >
                {t("episodes.save")}
              </Button>
            </div>
          </section>
        ) : (
          <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium">{t("episodes.title")}</h2>
              <span className="text-sm tabular-nums text-muted-foreground">
                {t("episodes.progress", { watched: optimisticCount, total })}
              </span>
            </div>

            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={isPending || atStart}
                onClick={() => commit(optimisticCount - 1)}
                aria-label={t("episodes.decrement")}
              >
                <MinusIcon aria-hidden />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={isPending || atEnd}
                onClick={() => commit(optimisticCount + 1)}
                aria-label={t("episodes.increment")}
              >
                <PlusIcon aria-hidden />
              </Button>
              {atEnd ? (
                <span className="ml-auto inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCheckIcon className="size-4" aria-hidden />
                  {t("episodes.completed")}
                </span>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="ml-auto gap-1.5"
                  disabled={isPending}
                  onClick={() => commit(total)}
                >
                  <CheckCheckIcon className="size-4" aria-hidden />
                  {t("episodes.markComplete")}
                </Button>
              )}
            </div>
          </section>
        )
      ) : null}

      {episodes.length > 0 ? (
        <section className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <button
            type="button"
            onClick={() => setGuideOpen((prev) => !prev)}
            aria-expanded={guideOpen}
            className="flex items-center gap-2 p-3 text-left transition-colors hover:text-foreground"
          >
            <ListVideoIcon className="size-4 text-muted-foreground" aria-hidden />
            <span className="text-sm font-semibold tracking-tight">
              {t("episodeGuide.panelTitle")}
            </span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
              {episodes.length}
            </span>
            <ChevronDownIcon
              className={cn(
                "ml-auto size-4 text-muted-foreground transition-transform",
                guideOpen && "rotate-180",
              )}
              aria-hidden
            />
          </button>

          {guideOpen ? (
            <div className="border-t p-3">
              <EpisodeGuideList
                episodes={episodes}
                watchedCount={optimisticCount}
                readOnly={readOnly}
                isPending={isPending}
                onSelectProgress={commit}
              />
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
