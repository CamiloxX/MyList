"use client";

import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { BadgeDefinition, BadgeTier } from "../types";
import { BadgeIcon, sanitizeBadgeIconUrl } from "./badge-icon";

type TierPalette = {
  highlight: string;
  mid: string;
  shadow: string;
  stroke: string;
  tint: string;
  pillText: string;
  pillBg: string;
  pillBorder: string;
  barGradient: string;
};

const TIER_PALETTE: Record<BadgeTier, TierPalette> = {
  bronze: {
    highlight: "#F3C391",
    mid: "#C87533",
    shadow: "#6E3812",
    stroke: "rgba(240, 178, 122, 0.72)",
    tint: "rgba(200, 117, 51, 0.24)",
    pillText: "text-[#F5C99B]",
    pillBg: "bg-[#C87533]/18",
    pillBorder: "border-[#F0B27A]/35",
    barGradient: "from-[#C87533] via-[#F3C391] to-[#6E3812]",
  },
  silver: {
    highlight: "#F8FAFC",
    mid: "#CBD5E1",
    shadow: "#64748B",
    stroke: "rgba(226, 232, 240, 0.78)",
    tint: "rgba(203, 213, 225, 0.22)",
    pillText: "text-[#E2E8F0]",
    pillBg: "bg-[#94A3B8]/18",
    pillBorder: "border-[#CBD5E1]/35",
    barGradient: "from-[#94A3B8] via-[#F8FAFC] to-[#64748B]",
  },
  gold: {
    highlight: "#FFF3B0",
    mid: "#EAB308",
    shadow: "#925E0C",
    stroke: "rgba(253, 227, 149, 0.85)",
    tint: "rgba(234, 179, 8, 0.26)",
    pillText: "text-[#FDE395]",
    pillBg: "bg-[#EAB308]/18",
    pillBorder: "border-[#FFF3B0]/40",
    barGradient: "from-[#EAB308] via-[#FFF3B0] to-[#925E0C]",
  },
};

const DODECAGON_POINTS = Array.from({ length: 12 }, (_, idx) => {
  const angle = ((idx * 30 - 90) * Math.PI) / 180;
  const r = 45;
  const x = (50 + r * Math.cos(angle)).toFixed(2);
  const y = (50 + r * Math.sin(angle)).toFixed(2);
  return `${x},${y}`;
}).join(" ");

const COMPASS_TICKS = [0, 90, 180, 270] as const;
const AUTO_DISMISS_MS = 4600;

type QueuePosition = {
  current: number;
  total: number;
};

/**
 * Engraved, console-grade metallic achievement plaque shown when a user unlocks
 * (or replays) a badge. Features a bespoke faceted tier medallion, single
 * mechanical lock-in shockwave, angled metallic glint, staggered editorial reveal,
 * hover/touch-pausable progress hairline, and multi-badge queue badge.
 */
export function BadgeUnlockOverlay({
  badge,
  queuePosition,
  onDismiss,
}: {
  badge: BadgeDefinition;
  queuePosition?: QueuePosition;
  onDismiss: () => void;
}) {
  const t = useTranslations("badges");
  const uid = useId().replace(/:/g, "");
  const palette = TIER_PALETTE[badge.tier];

  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const closingRef = useRef(false);
  const remainingMsRef = useRef(AUTO_DISMISS_MS);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const hoveredRef = useRef(false);
  const focusedRef = useRef(false);
  const touchedRef = useRef(false);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setLeaving(true);
    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      onDismiss();
    }, 200);
  }, [onDismiss]);

  const startTimer = useCallback(() => {
    if (closingRef.current) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    startedAtRef.current = Date.now();
    timerRef.current = window.setTimeout(requestClose, remainingMsRef.current);
  }, [requestClose]);

  const syncPauseState = useCallback(() => {
    if (closingRef.current) return;
    const shouldPause = hoveredRef.current || focusedRef.current || touchedRef.current;
    if (shouldPause && !pausedRef.current) {
      pausedRef.current = true;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const elapsed = Date.now() - startedAtRef.current;
      remainingMsRef.current = Math.max(250, remainingMsRef.current - elapsed);
      setPaused(true);
    } else if (!shouldPause && pausedRef.current) {
      pausedRef.current = false;
      setPaused(false);
      startTimer();
    }
  }, [startTimer]);

  useEffect(() => {
    try {
      navigator.vibrate?.([16, 28, 32]);
    } catch {
      // Vibration is progressive enhancement only.
    }

    startTimer();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      window.removeEventListener("keydown", onKey);
    };
  }, [requestClose, startTimer]);

  const metalGradId = `mylist-medal-metal-${uid}`;
  const bevelGradId = `mylist-medal-bevel-${uid}`;
  const titleId = `mylist-unlock-title-${uid}`;
  const descId = `mylist-unlock-desc-${uid}`;
  const safeIconUrl = sanitizeBadgeIconUrl(badge.iconUrl);

  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-labelledby={titleId}
      aria-describedby={descId}
      className={cn(
        "fixed inset-0 z-[70] flex items-end justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center sm:pb-4",
        leaving ? "animate-out fade-out duration-200" : "animate-in fade-in duration-200",
      )}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={t("closeAria")}
        onClick={requestClose}
        className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
      />

      {/* Interactive trophy plaque */}
      <div
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") {
            hoveredRef.current = true;
            syncPauseState();
          }
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") {
            hoveredRef.current = false;
            syncPauseState();
          }
        }}
        onTouchStart={() => {
          touchedRef.current = true;
          syncPauseState();
        }}
        onTouchEnd={() => {
          touchedRef.current = false;
          syncPauseState();
        }}
        onTouchCancel={() => {
          touchedRef.current = false;
          syncPauseState();
        }}
        onFocusCapture={() => {
          focusedRef.current = true;
          syncPauseState();
        }}
        onBlurCapture={(e) => {
          if (e.currentTarget.contains(e.relatedTarget)) return;
          focusedRef.current = false;
          syncPauseState();
        }}
        className={cn(
          "relative w-full max-w-[440px] overflow-hidden rounded-2xl border border-white/12 bg-[#16091e]/96 text-[#FEF7E4]",
          "shadow-[0_24px_64px_-12px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.14)]",
          leaving ? "mylist-plaque-exit" : "mylist-plaque-enter",
          paused && "mylist-plaque-paused",
        )}
      >
        {/* Subtle tier radial illumination baked onto the plaque surface */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage: `radial-gradient(120% 90% at 16% 0%, ${palette.tint}, transparent 62%)`,
          }}
        />

        <div className="relative flex items-center gap-4 p-4 sm:gap-5 sm:p-5">
          {/* Bespoke faceted metallic SVG medallion */}
          <div className="relative flex size-20 shrink-0 items-center justify-center sm:size-24">
            {/* Single physical lock-in shockwave hairline */}
            <span
              aria-hidden
              className="mylist-medal-shockwave pointer-events-none absolute inset-0 rounded-full border"
              style={{ borderColor: palette.stroke }}
            />

            <div className="mylist-medal-strike relative flex size-full items-center justify-center">
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 size-full drop-shadow-[0_8px_18px_rgba(0,0,0,0.6)]"
                aria-hidden
              >
                <title>{badge.name}</title>
                <defs>
                  <linearGradient id={metalGradId} x1="12%" y1="6%" x2="88%" y2="94%">
                    <stop offset="0%" stopColor={palette.highlight} />
                    <stop offset="48%" stopColor={palette.mid} />
                    <stop offset="100%" stopColor={palette.shadow} />
                  </linearGradient>
                  <linearGradient id={bevelGradId} x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor={palette.shadow} />
                    <stop offset="55%" stopColor={palette.mid} />
                    <stop offset="100%" stopColor={palette.highlight} />
                  </linearGradient>
                </defs>

                {/* Faceted outer metallic bezel */}
                <polygon
                  points={DODECAGON_POINTS}
                  fill={`url(#${metalGradId})`}
                  stroke={palette.highlight}
                  strokeOpacity="0.45"
                  strokeWidth="0.9"
                />

                {/* Recessed counter-bevel ring */}
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke={`url(#${bevelGradId})`}
                  strokeWidth="2.5"
                />

                {/* Dark obsidian enamel medallion core */}
                <circle cx="50" cy="50" r="35" fill="#110617" />

                {/* Etched hairline circle and minimalist laurel arcs */}
                <circle
                  cx="50"
                  cy="50"
                  r="32"
                  fill="none"
                  stroke={palette.highlight}
                  strokeOpacity="0.22"
                  strokeWidth="0.7"
                />
                <path
                  d="M 22 62 A 30 30 0 0 1 22 38"
                  fill="none"
                  stroke={palette.highlight}
                  strokeOpacity="0.32"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeDasharray="2.5 3.5"
                />
                <path
                  d="M 78 38 A 30 30 0 0 1 78 62"
                  fill="none"
                  stroke={palette.highlight}
                  strokeOpacity="0.32"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeDasharray="2.5 3.5"
                />

                {/* Cardinal etched compass ticks */}
                {COMPASS_TICKS.map((deg) => (
                  <line
                    key={deg}
                    x1="50"
                    y1="9"
                    x2="50"
                    y2="13.5"
                    stroke={palette.highlight}
                    strokeOpacity="0.75"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    transform={`rotate(${deg} 50 50)`}
                  />
                ))}
              </svg>

              {/* Medallion center artwork */}
              <div className="relative z-10 flex size-12 items-center justify-center overflow-hidden rounded-full sm:size-14">
                {safeIconUrl ? (
                  // biome-ignore lint/performance/noImgElement: user-uploaded badge artwork on an arbitrary URL.
                  <img
                    src={safeIconUrl}
                    alt={badge.name}
                    className="size-12 rounded-full object-cover ring-1 ring-white/25 sm:size-14"
                  />
                ) : (
                  <span style={{ color: palette.highlight }}>
                    <BadgeIcon
                      iconKey={badge.iconKey}
                      iconUrl={null}
                      name={badge.name}
                      className="size-7 drop-shadow-[0_2px_6px_rgba(0,0,0,0.65)] sm:size-8"
                    />
                  </span>
                )}
              </div>

              {/* One-shot angled metallic sheen clipped inside medallion */}
              <span
                aria-hidden
                className="pointer-events-none absolute inset-1.5 overflow-hidden rounded-full"
              >
                <span className="mylist-medal-glint absolute -inset-y-4 left-0 w-10 bg-gradient-to-r from-transparent via-white/45 to-transparent" />
              </span>
            </div>
          </div>

          {/* Editorial copy block with staggered reveal */}
          <div className="min-w-0 flex-1 text-left">
            <div
              className="mylist-unlock-reveal flex items-center justify-between gap-2"
              style={{ animationDelay: "160ms" }}
            >
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                    palette.pillBg,
                    palette.pillBorder,
                    palette.pillText,
                  )}
                >
                  {t(`tiers.${badge.tier}`)}
                </span>
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#FEF7E4]/75">
                  {t("toast.unlocked")}
                </span>
                {queuePosition ? (
                  <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-[#FEF7E4]/80">
                    {queuePosition.current}/{queuePosition.total}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={requestClose}
                aria-label={t("closeAria")}
                className="-mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[#FEF7E4]/60 transition-colors hover:bg-white/10 hover:text-[#FEF7E4]"
              >
                <XIcon className="size-4" aria-hidden />
              </button>
            </div>

            <h2
              id={titleId}
              className="mylist-unlock-reveal mt-1 font-display text-lg font-bold leading-snug tracking-tight text-[#FEF7E4] sm:text-xl"
              style={{ animationDelay: "230ms" }}
            >
              {badge.name}
            </h2>

            <p
              id={descId}
              className="mylist-unlock-reveal mt-0.5 line-clamp-2 text-xs leading-relaxed text-[#FEF7E4]/72 sm:text-[13px]"
              style={{ animationDelay: "300ms" }}
            >
              {badge.description}
            </p>
          </div>
        </div>

        {/* Hairline auto-dismiss countdown synced with hover/touch pause */}
        <div className="h-[2px] w-full bg-white/8" aria-hidden>
          <div
            className={cn(
              "mylist-unlock-timer h-full w-full origin-left bg-gradient-to-r",
              palette.barGradient,
            )}
            style={{ animationDuration: `${AUTO_DISMISS_MS}ms` }}
          />
        </div>
      </div>
    </div>
  );
}
