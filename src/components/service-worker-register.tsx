"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

const MANUAL_RELOAD_FLAG = "mylist-manual-sw-reload";
const UPDATE_CHECK_COOLDOWN_MS = 5 * 60 * 1000;

/**
 * Registers `/sw.js` on mount in production only. Dev keeps the worker out
 * of the way so HMR and Turbopack don't fight a cache layer that's only
 * there to satisfy PWA installability criteria.
 *
 * Also checks for updates when returning to the app after >5 min and prompts
 * with a non-intrusive toast whenever a newer Service Worker takes control.
 */
export function ServiceWorkerRegister() {
  const t = useTranslations("pwa");
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    let unmounted = false;
    let registration: ServiceWorkerRegistration | undefined;
    let hadController = Boolean(navigator.serviceWorker.controller);
    let lastCheckAt = Date.now();

    const onControllerChange = () => {
      if (!hadController) {
        hadController = true;
        return;
      }

      try {
        if (sessionStorage.getItem(MANUAL_RELOAD_FLAG) === "1") {
          sessionStorage.removeItem(MANUAL_RELOAD_FLAG);
          return;
        }
      } catch {
        // Ignore storage restrictions in private contexts.
      }

      const translate = tRef.current;
      toast(translate("updateAvailableTitle"), {
        id: "sw-update-available",
        description: translate("updateAvailableBody"),
        duration: 15_000,
        action: {
          label: translate("reloadNow"),
          onClick: () => window.location.reload(),
        },
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastCheckAt < UPDATE_CHECK_COOLDOWN_MS) return;
      lastCheckAt = now;
      registration?.update().catch(() => undefined);
    };

    const register = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .then((reg) => {
          if (!unmounted) registration = reg;
        })
        .catch((err) => {
          console.warn("[sw] registration failed", err);
        });
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
    }

    return () => {
      unmounted = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("load", register);
    };
  }, []);

  return null;
}
