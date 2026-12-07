"use client";

import { useEffect, useState } from "react";
import { Particles } from "@/components/ui/particles";

/**
 * Mounts the Particles canvas as a fixed full-viewport background. Lives
 * behind everything (`-z-10`) and never captures pointer events. Theme color
 * tracks both explicit `html.dark`/`html.light` classes (from ThemeToggle)
 * and system `prefers-color-scheme`.
 */
export function BackgroundParticles() {
  const [color, setColor] = useState("#ffffff");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const root = document.documentElement;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");

    const update = () => {
      const isDark = root.classList.contains("dark")
        ? true
        : root.classList.contains("light")
          ? false
          : mq.matches;
      setColor(isDark ? "#ffffff" : "#334155");
    };

    update();
    mq.addEventListener("change", update);
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });

    return () => {
      mq.removeEventListener("change", update);
      observer.disconnect();
    };
  }, []);

  return (
    <Particles
      className="fixed inset-0 -z-10 h-dvh w-screen"
      quantity={90}
      ease={70}
      color={color}
      refresh
    />
  );
}
