"use client";

import { CheckCircle2Icon, DownloadIcon, RefreshCwIcon, SmartphoneIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const MANUAL_RELOAD_FLAG = "mylist-manual-sw-reload";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type NavigatorWithStandalone = Navigator & { standalone?: boolean };

async function readActiveSwVersion(): Promise<string | null> {
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    const controller = navigator.serviceWorker.controller;
    if (controller) {
      const fromWorker = await new Promise<string | null>((resolve) => {
        const channel = new MessageChannel();
        const timer = window.setTimeout(() => {
          channel.port1.onmessage = null;
          resolve(null);
        }, 1000);

        channel.port1.onmessage = (event: MessageEvent<{ version?: string }>) => {
          window.clearTimeout(timer);
          channel.port1.onmessage = null;
          resolve(typeof event.data?.version === "string" ? event.data.version : null);
        };

        try {
          controller.postMessage({ type: "GET_VERSION" }, [channel.port2]);
        } catch {
          window.clearTimeout(timer);
          resolve(null);
        }
      });

      if (fromWorker) return fromWorker;
    }
  }

  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const keys = await caches.keys();
      for (const key of keys) {
        const match = /^mylist-(v\d+)$/.exec(key);
        if (match?.[1]) return match[1];
      }
    } catch {
      // CacheStorage may throw in sandboxed or restricted frames.
    }
  }

  return null;
}

/**
 * In-app PWA updater & cache reset card for Settings.
 *
 * Updates the active Service Worker (`update()` + `SKIP_WAITING` without
 * calling `unregister()`, so existing Web Push subscriptions remain intact),
 * clears internal `CacheStorage`, and triggers a clean reload. When not
 * running standalone on browsers supporting `beforeinstallprompt`, also
 * exposes a direct install action.
 */
export function AppUpdateCard() {
  const t = useTranslations("settings.appUpdate");
  const [isStandalone, setIsStandalone] = useState(false);
  const [swVersion, setSwVersion] = useState<string | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  useEffect(() => {
    let active = true;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as NavigatorWithStandalone).standalone === true;
    setIsStandalone(standalone);

    void readActiveSwVersion().then((version) => {
      if (active && version) setSwVersion(version);
    });

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsStandalone(true);
      setInstallEvent(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleForceUpdate = async () => {
    setIsUpdating(true);
    try {
      sessionStorage.setItem(MANUAL_RELOAD_FLAG, "1");
    } catch {
      // Ignore storage restrictions in private browsing.
    }

    try {
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          regs.map(async (reg) => {
            await reg.update().catch(() => undefined);
            reg.waiting?.postMessage({ type: "SKIP_WAITING" });
          }),
        );
      }

      if (typeof window !== "undefined" && "caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
    } catch (err) {
      console.warn("[pwa-update] cache refresh failed", err);
    }

    toast.success(t("updatedToast"));
    window.setTimeout(() => {
      window.location.reload();
    }, 350);
  };

  const handleInstall = async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "accepted") {
        setInstallEvent(null);
      }
    } catch {
      // User dismissed the install prompt — no action needed.
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-medium">
          {isStandalone ? (
            <CheckCircle2Icon className="size-3.5 text-emerald-500" aria-hidden />
          ) : (
            <SmartphoneIcon className="size-3.5 text-muted-foreground" aria-hidden />
          )}
          {isStandalone ? t("modeStandalone") : t("modeBrowser")}
        </span>
        {swVersion ? (
          <span className="inline-flex items-center rounded-full border bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground">
            {t("versionBadge", { version: swVersion })}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={handleForceUpdate} disabled={isUpdating}>
          <RefreshCwIcon className={isUpdating ? "size-4 animate-spin" : "size-4"} aria-hidden />
          {isUpdating ? t("updating") : t("updateButton")}
        </Button>

        {!isStandalone && installEvent ? (
          <Button type="button" size="sm" variant="outline" onClick={handleInstall}>
            <DownloadIcon className="size-4" aria-hidden />
            {t("installButton")}
          </Button>
        ) : null}
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">{t("iconHint")}</p>
    </div>
  );
}
