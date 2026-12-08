"use client";

import { RotateCcwIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { BadgeTier, BadgeWithStatus } from "../types";
import { useBadgeCelebrate } from "./badge-celebration-provider";
import { BadgeIcon } from "./badge-icon";

const TIER_STYLES: Record<BadgeTier, string> = {
  bronze: "from-amber-500/20 to-amber-500/5 text-amber-600 dark:text-amber-400",
  silver: "from-slate-400/20 to-slate-400/5 text-slate-600 dark:text-slate-300",
  gold: "from-yellow-400/30 to-yellow-400/5 text-yellow-600 dark:text-yellow-400",
};

export function computeBadgeProgressPercent(current: number, target: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((current / target) * 100)));
}

export function BadgeCard({ badge }: { badge: BadgeWithStatus }) {
  const t = useTranslations("badges");
  const format = useFormatter();
  const celebrate = useBadgeCelebrate();
  const earnedAt = badge.earnedAt;
  const earnedDate = earnedAt != null ? new Date(earnedAt) : null;
  const hasValidEarnedDate = earnedDate !== null && !Number.isNaN(earnedDate.getTime());
  const earned = earnedAt != null;
  const pct = computeBadgeProgressPercent(badge.progress.current, badge.progress.target);

  const replayUnlock = () => {
    if (!earned) return;
    celebrate([badge]);
  };

  return (
    <article
      className={cn(
        "relative flex flex-col gap-3 rounded-xl border bg-card p-4 transition-all",
        earned ? "hover:border-primary/40 hover:shadow-xs" : "opacity-70 hover:opacity-100",
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            "flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br",
            TIER_STYLES[badge.tier],
            !earned && "grayscale",
          )}
        >
          <BadgeIcon
            iconKey={badge.iconKey}
            iconUrl={badge.iconUrl}
            name={badge.name}
            className="size-6"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <h3 className="font-medium leading-tight">{badge.name}</h3>
          <p className="mt-1 text-xs text-muted-foreground">{badge.description}</p>
        </div>
      </div>

      {earned ? (
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-0.5">
          {hasValidEarnedDate ? (
            <p className="text-xs text-muted-foreground">
              {t("earnedOn", {
                date: format.dateTime(earnedDate, {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                }),
              })}
            </p>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={replayUnlock}
            className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-primary/45 hover:bg-accent hover:text-primary"
          >
            <RotateCcwIcon className="size-3" aria-hidden />
            <span>{t("replayUnlock")}</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <div
            role="progressbar"
            aria-label={badge.name}
            aria-valuenow={Math.max(0, badge.progress.current)}
            aria-valuemin={0}
            aria-valuemax={Math.max(0, badge.progress.target)}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {t("progress", {
              current: badge.progress.current,
              target: badge.progress.target,
            })}
          </p>
        </div>
      )}
    </article>
  );
}
