"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { playMyListIntroSound, preloadMyListIntroSound } from "./sounds";
import "./mylist-intro-splash.css";

export const MYLIST_INTRO_STORAGE_KEY = "mylist:intro-shown";

export function computeEffectiveSplashHoldMs(holdMs: number, reducedMotion: boolean): number {
  return reducedMotion ? Math.min(holdMs, 650) : holdMs;
}

export function buildPrePaintSplashSkipScript(storageKey: string): string {
  return `try{if(sessionStorage.getItem(${JSON.stringify(storageKey)})==="1"){document.documentElement.setAttribute("data-mylist-splash","skip");}}catch(e){}`;
}

export interface MyListIntroSplashProps {
  /** Exact path to the untouched original logo PNG (default: "/logo-mylist-full.png") */
  logoSrc?: string;
  /** Accessible alt text for the logo image */
  logoAlt?: string;
  /** Subtle uppercase caption below the logo (pass "" to hide) */
  tagline?: string;
  /** Accessible status label announced by screen readers */
  ariaLabel: string;
  /** Label for optional skip button when allowSkip is enabled */
  skipLabel?: string;
  /**
   * Show once per app entry / PWA session via sessionStorage (default: true).
   * Prevents re-running on internal route navigation while always showing on
   * fresh PC tab entry or fresh mobile PWA launch.
   */
  oncePerSession?: boolean;
  /** sessionStorage key used when oncePerSession is true */
  storageKey?: string;
  /** Play /sounds/mylist-intro.mp3 when allowed (default: true) */
  soundEnabled?: boolean;
  /**
   * Allow early tap/click dismissal (default: false so resting a thumb on
   * mobile while launching the PWA doesn't accidentally cancel the intro).
   */
  allowSkip?: boolean;
  /** Milliseconds to hold before smoothly lifting the curtain (default: 1380) */
  holdMs?: number;
  /** Called once the splash finishes exiting and unmounts */
  onComplete?: () => void;
}

/**
 * Full-screen zero-flash MyList entry splash for Mobile PWA Launch & PC Web Entry.
 *
 * - Renders the opaque themed overlay immediately on frame 0 of SSR HTML so the
 *   underlying page never flashes before React hydrates.
 * - Inline synchronous script sets html[data-mylist-splash="skip"] before paint
 *   when the intro already played in this session (zero splash flash on refresh).
 * - Animates the exact original /logo-mylist-full.png untouched (0 pixel edits)
 *   only after the PNG finishes decoding so slow mobile networks never pop in a
 *   half-loaded image.
 */
export function MyListIntroSplash({
  logoSrc = "/logo-mylist-full.png",
  logoAlt = "MyList",
  tagline = "",
  ariaLabel,
  skipLabel = "",
  oncePerSession = true,
  storageKey = MYLIST_INTRO_STORAGE_KEY,
  soundEnabled = true,
  allowSkip = false,
  holdMs = 1380,
  onComplete,
}: MyListIntroSplashProps) {
  const [mounted, setMounted] = useState<boolean>(true);
  const [ready, setReady] = useState<boolean>(false);
  const [exiting, setExiting] = useState<boolean>(false);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const prevOverflowRef = useRef<string | null>(null);
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const restoreScroll = useCallback(() => {
    if (typeof document === "undefined") return;
    if (prevOverflowRef.current !== null) {
      document.documentElement.style.overflow = prevOverflowRef.current;
      prevOverflowRef.current = null;
    }
  }, []);

  const beginExit = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    clearTimers();
    setExiting(true);

    const unmountId = window.setTimeout(() => {
      restoreScroll();
      setMounted(false);
      onCompleteRef.current?.();
    }, 390);
    timersRef.current.push(unmountId);
  }, [clearTimers, restoreScroll]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // If already shown in this session/PWA run, unmount silently
    let alreadyShown = false;
    if (oncePerSession) {
      try {
        alreadyShown =
          window.sessionStorage.getItem(storageKey) === "1" ||
          document.documentElement.getAttribute("data-mylist-splash") === "skip";
      } catch {
        alreadyShown = false;
      }
    }

    if (alreadyShown) {
      setMounted(false);
      onCompleteRef.current?.();
      return;
    }

    // Lock background scroll cleanly on mobile PWA & PC while splash is active
    prevOverflowRef.current = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.documentElement.removeAttribute("data-mylist-splash");

    if (soundEnabled) {
      preloadMyListIntroSound();
    }

    let cancelled = false;
    let started = false;
    let rafId: number | null = null;
    let earlyGestureCleanup: (() => void) | null = null;

    const startChoreography = () => {
      if (cancelled || started) return;
      started = true;

      if (oncePerSession) {
        try {
          window.sessionStorage.setItem(storageKey, "1");
        } catch {
          // Ignore storage restrictions
        }
      }

      setReady(true);

      if (soundEnabled) {
        void playMyListIntroSound().then((played) => {
          if (played || cancelled) return;
          // If cold autoplay was blocked, allow an early tap within 320ms to play in sync
          const retryOnce = () => {
            cleanupGesture();
            void playMyListIntroSound();
          };
          const cleanupGesture = () => {
            window.removeEventListener("pointerdown", retryOnce);
            window.removeEventListener("keydown", retryOnce);
            earlyGestureCleanup = null;
          };
          earlyGestureCleanup = cleanupGesture;
          window.addEventListener("pointerdown", retryOnce, { once: true, passive: true });
          window.addEventListener("keydown", retryOnce, { once: true });
          const windowExpire = window.setTimeout(cleanupGesture, 320);
          timersRef.current.push(windowExpire);
        });
      }

      const reducedMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const effectiveHold = computeEffectiveSplashHoldMs(holdMs, reducedMotion);
      const exitId = window.setTimeout(beginExit, effectiveHold);
      timersRef.current.push(exitId);
    };

    // Wait for exact PNG decode (capped at 180ms so slow networks never stall)
    const fallbackTimer = window.setTimeout(startChoreography, 180);
    timersRef.current.push(fallbackTimer);

    const img = imgRef.current;
    let removeImgListeners: (() => void) | null = null;

    if (img) {
      if (img.complete && img.naturalWidth > 0) {
        rafId = window.requestAnimationFrame(startChoreography);
      } else if (typeof img.decode === "function") {
        img.decode().then(startChoreography, startChoreography);
      } else {
        img.addEventListener("load", startChoreography, { once: true });
        img.addEventListener("error", startChoreography, { once: true });
        removeImgListeners = () => {
          img.removeEventListener("load", startChoreography);
          img.removeEventListener("error", startChoreography);
        };
      }
    } else {
      // Defer even when ref is missing so React Strict Mode mount-cleanup-remount never writes storage prematurely
      rafId = window.requestAnimationFrame(startChoreography);
    }

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      removeImgListeners?.();
      earlyGestureCleanup?.();
      clearTimers();
      restoreScroll();
    };
  }, [oncePerSession, storageKey, soundEnabled, holdMs, beginExit, clearTimers, restoreScroll]);

  useEffect(() => {
    if (!mounted || !allowSkip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === " " || e.key === "Enter") {
        beginExit();
      }
    };
    const overlay = overlayRef.current;
    const onPointerDown = () => {
      beginExit();
    };
    window.addEventListener("keydown", onKeyDown);
    overlay?.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      overlay?.removeEventListener("pointerdown", onPointerDown);
    };
  }, [mounted, allowSkip, beginExit]);

  if (!mounted) return null;

  const maskValue = `url("${logoSrc}")`;
  const prePaintSkipScript = oncePerSession ? buildPrePaintSplashSkipScript(storageKey) : "";

  return (
    <>
      {prePaintSkipScript ? (
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted synchronous pre-paint sessionStorage check with no user input
          dangerouslySetInnerHTML={{ __html: prePaintSkipScript }}
        />
      ) : null}

      <div
        ref={overlayRef}
        className={`ml-splash-overlay${exiting ? " ml-splash-exiting" : ""}`}
        data-ready={ready ? "true" : "false"}
        role="status"
        aria-label={ariaLabel}
      >
        <div className="ml-splash-grain" aria-hidden="true" />
        <div className="ml-splash-stage">
          <div className="ml-splash-aperture" aria-hidden="true" />
          <div className="ml-splash-ring" aria-hidden="true" />

          <div className="ml-splash-logo-wrap">
            {/* biome-ignore lint/performance/noImgElement: exact intrinsic PNG required for synchronous decode and CSS alpha-mask alignment */}
            <img
              ref={imgRef}
              src={logoSrc}
              alt={logoAlt}
              className="ml-splash-logo-img"
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              draggable={false}
            />
            <div
              className="ml-splash-sheen"
              aria-hidden="true"
              style={{
                WebkitMaskImage: maskValue,
                maskImage: maskValue,
              }}
            />
          </div>

          {tagline ? <p className="ml-splash-tagline">{tagline}</p> : null}
        </div>

        {allowSkip && skipLabel ? (
          <button
            type="button"
            className="ml-splash-skip"
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              beginExit();
            }}
          >
            {skipLabel}
          </button>
        ) : null}
      </div>
    </>
  );
}
