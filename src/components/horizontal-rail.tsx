"use client";

// Client interactivity required for scroll position measurement, prev/next controls,
// and pause-aware auto-advance timing.
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { computeNextCarouselScrollLeft } from "./horizontal-rail-math";

type HorizontalRailProps = {
  header: ReactNode;
  children?: ReactNode;
  prevLabel: string;
  nextLabel: string;
  /** Interval in ms for automatic smooth advancing; omits auto-advance when unset or <= 0. */
  autoAdvanceMs?: number;
  className?: string;
  railClassName?: string;
};

export function HorizontalRail({
  header,
  children,
  prevLabel,
  nextLabel,
  autoAdvanceMs,
  className,
  railClassName,
}: HorizontalRailProps) {
  const railRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);
  const lastManualAtRef = useRef(0);

  const [canScroll, setCanScroll] = useState(false);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  const isLoop = Boolean(autoAdvanceMs && autoAdvanceMs > 0);

  const syncScrollState = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const overflows = maxScroll > 4;
    setCanScroll(overflows);
    if (!overflows) {
      setAtStart(true);
      setAtEnd(true);
      return;
    }
    setAtStart(el.scrollLeft <= 8);
    setAtEnd(el.scrollLeft >= maxScroll - 8);
  }, []);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    syncScrollState();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(syncScrollState);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [syncScrollState]);

  // Re-evaluate overflow when rail children change without resizing the container box.
  // biome-ignore lint/correctness/useExhaustiveDependencies: children intentionally triggers scrollWidth re-measurement
  useEffect(() => {
    syncScrollState();
  }, [children, syncScrollState]);

  useEffect(() => {
    if (!autoAdvanceMs || autoAdvanceMs <= 0) return;
    const mq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    if (mq?.matches) return;

    const timerId = window.setInterval(() => {
      const el = railRef.current;
      if (!el) return;
      if (pausedRef.current || document.hidden || mq?.matches) return;
      if (Date.now() - lastManualAtRef.current < autoAdvanceMs) return;

      const nextLeft = computeNextCarouselScrollLeft({
        scrollLeft: el.scrollLeft,
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        direction: 1,
        loop: true,
        stepFraction: 0.46,
      });
      if (nextLeft !== null) {
        el.scrollTo({ left: nextLeft, behavior: "smooth" });
      }
    }, autoAdvanceMs);

    return () => {
      window.clearInterval(timerId);
    };
  }, [autoAdvanceMs]);

  const scrollByDirection = (direction: -1 | 1) => {
    const el = railRef.current;
    if (!el) return;
    lastManualAtRef.current = Date.now();
    const nextLeft = computeNextCarouselScrollLeft({
      scrollLeft: el.scrollLeft,
      clientWidth: el.clientWidth,
      scrollWidth: el.scrollWidth,
      direction,
      loop: isLoop,
      stepFraction: 0.68,
    });
    if (nextLeft !== null) {
      el.scrollTo({ left: nextLeft, behavior: "smooth" });
    }
  };

  const navBtnClass =
    "inline-flex size-8 items-center justify-center rounded-full border border-border/80 bg-card/80 text-foreground shadow-xs backdrop-blur-sm transition-all hover:border-primary/50 hover:bg-accent hover:text-primary disabled:pointer-events-none disabled:opacity-35";

  return (
    <section
      className={cn("flex min-w-0 max-w-full flex-col gap-3", className)}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") pausedRef.current = true;
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") pausedRef.current = false;
      }}
      onFocusCapture={() => {
        pausedRef.current = true;
      }}
      onBlurCapture={() => {
        pausedRef.current = false;
      }}
      onTouchStart={() => {
        pausedRef.current = true;
      }}
      onTouchEnd={() => {
        pausedRef.current = false;
      }}
      onTouchCancel={() => {
        pausedRef.current = false;
      }}
    >
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">{header}</div>
        {canScroll ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollByDirection(-1)}
              disabled={!isLoop && atStart}
              aria-label={prevLabel}
              title={prevLabel}
              className={navBtnClass}
            >
              <ChevronLeftIcon className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => scrollByDirection(1)}
              disabled={!isLoop && atEnd}
              aria-label={nextLabel}
              title={nextLabel}
              className={navBtnClass}
            >
              <ChevronRightIcon className="size-4" aria-hidden />
            </button>
          </div>
        ) : null}
      </div>

      <div
        ref={railRef}
        onScroll={syncScrollState}
        onWheel={() => {
          lastManualAtRef.current = Date.now();
        }}
        onTouchMove={() => {
          lastManualAtRef.current = Date.now();
        }}
        className={cn(
          "scrollbar-subtle -mx-1 flex max-w-full snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-3",
          railClassName,
        )}
      >
        {children}
      </div>
    </section>
  );
}
