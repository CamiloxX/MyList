"use client";

import { CheckCircle2Icon, StarIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { BrandLogo } from "@/components/brand/brand-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PLATFORMS } from "../schemas";
import { PlatformIcon } from "./platform-icon";

export type ReviewCelebrationPayload = {
  id: string;
  mediaTitle?: string;
  rating: number | null;
  platform: string | null;
  notes: string | null;
  onComplete?: () => void;
};

type ParticleSpec = {
  tx: string;
  ty: string;
  rot: string;
  color: string;
  delay: string;
  size: string;
};

type ParticleStyle = CSSProperties & {
  "--tx": string;
  "--ty": string;
  "--rot": string;
};

const BURST_PARTICLES: readonly ParticleSpec[] = [
  { tx: "-88px", ty: "-66px", rot: "-40deg", color: "#FD5765", delay: "40ms", size: "8px" },
  { tx: "88px", ty: "-64px", rot: "45deg", color: "#FDE395", delay: "70ms", size: "9px" },
  { tx: "-104px", ty: "-8px", rot: "-75deg", color: "#A855F7", delay: "100ms", size: "7px" },
  { tx: "104px", ty: "-10px", rot: "80deg", color: "#FD5765", delay: "60ms", size: "8px" },
  { tx: "-74px", ty: "54px", rot: "-110deg", color: "#FDE395", delay: "120ms", size: "7px" },
  { tx: "78px", ty: "56px", rot: "95deg", color: "#FEF7E4", delay: "90ms", size: "6px" },
  { tx: "-44px", ty: "-92px", rot: "-25deg", color: "#FEF7E4", delay: "140ms", size: "6px" },
  { tx: "46px", ty: "-90px", rot: "30deg", color: "#A855F7", delay: "50ms", size: "8px" },
  { tx: "-116px", ty: "26px", rot: "-60deg", color: "#FD5765", delay: "160ms", size: "6px" },
  { tx: "116px", ty: "28px", rot: "65deg", color: "#FDE395", delay: "150ms", size: "7px" },
  { tx: "-24px", ty: "-104px", rot: "15deg", color: "#FDE395", delay: "110ms", size: "7px" },
  { tx: "22px", ty: "-102px", rot: "-20deg", color: "#FD5765", delay: "130ms", size: "6px" },
];

const KNOWN_PLATFORMS = new Set<string>(PLATFORMS);
const STAR_COUNT = 5;
const AUTO_DISMISS_MS = 3800;

/**
 * Full-screen animated confirmation popup shown right after saving a watch entry
 * / review in `WatchEntryForm`. Mirrors `BadgeUnlockOverlay` aesthetics while
 * highlighting the smiling-fox brand logo, burst particles, animated rating
 * stars, platform pill, and quote notes preview.
 */
export function ReviewCelebrationOverlay({
  review,
  onDismiss,
}: {
  review: ReviewCelebrationPayload;
  onDismiss: () => void;
}) {
  const t = useTranslations("library.watchEntry.celebration");
  const tPlatforms = useTranslations("platforms");
  const [leaving, setLeaving] = useState(false);
  const closingRef = useRef(false);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setLeaving(true);
    window.setTimeout(onDismiss, 220);
  }, [onDismiss]);

  useEffect(() => {
    const autoCloseId = window.setTimeout(requestClose, AUTO_DISMISS_MS);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(autoCloseId);
      window.removeEventListener("keydown", onKey);
    };
  }, [requestClose]);

  const platformLabel = review.platform
    ? KNOWN_PLATFORMS.has(review.platform)
      ? tPlatforms(review.platform as (typeof PLATFORMS)[number])
      : review.platform
    : null;

  const hasSummary = Boolean(review.rating || platformLabel || review.notes);

  return (
    <div
      role="alertdialog"
      aria-live="polite"
      aria-label={t("heading")}
      className={cn(
        "fixed inset-0 z-[60] flex items-center justify-center p-4",
        leaving ? "animate-out fade-out duration-200" : "animate-in fade-in duration-300",
      )}
    >
      <button
        type="button"
        aria-label={t("dismissAria")}
        onClick={requestClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />

      <div
        className={cn(
          "relative w-full max-w-sm overflow-hidden rounded-3xl border border-[#FDE395]/25 bg-card p-7 text-center shadow-2xl sm:p-8",
          leaving
            ? "animate-out zoom-out-95 fade-out duration-200"
            : "animate-in zoom-in-75 slide-in-from-bottom-6 fade-in duration-400",
        )}
      >
        {/* Ambient brand aura + particle burst */}
        <div
          className="pointer-events-none relative mx-auto mb-3 flex h-32 w-40 items-center justify-center"
          aria-hidden
        >
          <div className="absolute size-36 rounded-full bg-gradient-to-br from-[#6A0DB6]/40 via-[#FD5765]/30 to-[#FDE395]/25 opacity-90 blur-2xl" />
          {BURST_PARTICLES.map((particle) => {
            const style: ParticleStyle = {
              width: particle.size,
              height: particle.size,
              backgroundColor: particle.color,
              animationDelay: particle.delay,
              "--tx": particle.tx,
              "--ty": particle.ty,
              "--rot": particle.rot,
            };
            return (
              <span
                key={`${particle.tx}:${particle.ty}`}
                style={style}
                className="mylist-review-particle absolute left-1/2 top-1/2 rounded-[2px] shadow-sm"
              />
            );
          })}
          <div className="mylist-review-fox-pop relative z-10">
            <BrandLogo height={116} className="drop-shadow-[0_12px_24px_rgba(106,13,182,0.35)]" />
          </div>
        </div>

        <div className="flex flex-col items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-600 dark:text-emerald-400">
            <CheckCircle2Icon className="size-3.5" aria-hidden />
            {t("eyebrow")}
          </span>

          <h2 className="font-display text-2xl font-extrabold leading-tight tracking-tight">
            {t("heading")}
          </h2>

          {review.mediaTitle ? (
            <p className="line-clamp-2 text-sm font-semibold text-primary">{review.mediaTitle}</p>
          ) : null}

          <p className="text-xs text-muted-foreground">{t("subtitle")}</p>

          {hasSummary ? (
            <div className="mt-1 flex w-full flex-col items-center gap-2 rounded-2xl border bg-muted/40 px-4 py-3">
              {review.rating ? (
                <div className="flex items-center gap-2">
                  <div className="inline-flex items-center gap-0.5" aria-hidden>
                    {Array.from({ length: STAR_COUNT }, (_, index) => {
                      const starIndex = index + 1;
                      const fullThreshold = starIndex * 2;
                      const halfThreshold = fullThreshold - 1;
                      const isFull = (review.rating ?? 0) >= fullThreshold;
                      const isHalf = !isFull && (review.rating ?? 0) >= halfThreshold;

                      return (
                        <div
                          key={starIndex}
                          className="mylist-review-star-pop relative size-5"
                          style={{ animationDelay: `${160 + index * 75}ms` }}
                        >
                          <StarIcon className="size-5 fill-transparent stroke-muted-foreground/35" />
                          {isHalf || isFull ? (
                            <div
                              className={cn("absolute inset-0 overflow-hidden", isHalf && "w-1/2")}
                            >
                              <StarIcon className="size-5 fill-amber-400 stroke-amber-500" />
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                  <span className="rounded-full bg-[#FDE395]/25 px-2 py-0.5 text-xs font-bold text-amber-600 dark:text-[#FDE395]">
                    {(review.rating / 2).toFixed(review.rating % 2 === 0 ? 0 : 1)} / 5
                  </span>
                </div>
              ) : null}

              {review.platform && platformLabel ? (
                <Badge variant="secondary" className="gap-1.5">
                  <PlatformIcon platform={review.platform} size="sm" />
                  {platformLabel}
                </Badge>
              ) : null}

              {review.notes ? (
                <p className="line-clamp-2 text-xs italic text-muted-foreground">
                  “{review.notes}”
                </p>
              ) : null}
            </div>
          ) : null}

          <Button
            type="button"
            size="sm"
            onClick={requestClose}
            className="mt-1 w-full rounded-xl font-semibold"
          >
            {t("dismissCta")}
          </Button>
        </div>

        {/* Auto-dismiss countdown bar */}
        <span
          className="mylist-review-countdown pointer-events-none absolute inset-x-0 bottom-0 h-1 origin-left bg-gradient-to-r from-[#6A0DB6] via-[#FD5765] to-[#FDE395]"
          aria-hidden
        />
      </div>
    </div>
  );
}
