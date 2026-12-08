"use client";

import {
  BarChart3Icon,
  CalendarClockIcon,
  CalendarIcon,
  CalendarRangeIcon,
  CompassIcon,
  CornerDownLeftIcon,
  LibraryIcon,
  ListIcon,
  ListOrderedIcon,
  type LucideIcon,
  NewspaperIcon,
  SearchIcon,
  SettingsIcon,
  TrophyIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

type Destination = { href: string; labelKey: string; Icon: LucideIcon };

// Mirrors the app's primary + secondary navigation so the palette is a fast
// keyboard route to anywhere. Labels reuse the existing `nav.*` messages.
export const COMMAND_DESTINATIONS: readonly Destination[] = [
  { href: "/library", labelKey: "library", Icon: LibraryIcon },
  { href: "/search", labelKey: "search", Icon: SearchIcon },
  { href: "/discover", labelKey: "discover", Icon: CompassIcon },
  { href: "/month", labelKey: "month", Icon: CalendarIcon },
  { href: "/schedule", labelKey: "schedule", Icon: CalendarClockIcon },
  { href: "/watch-order", labelKey: "watchOrder", Icon: ListOrderedIcon },
  { href: "/lists", labelKey: "lists", Icon: ListIcon },
  { href: "/year", labelKey: "year", Icon: CalendarRangeIcon },
  { href: "/stats", labelKey: "stats", Icon: BarChart3Icon },
  { href: "/badges", labelKey: "badges", Icon: TrophyIcon },
  { href: "/settings", labelKey: "settings", Icon: SettingsIcon },
  { href: "/changelog", labelKey: "changelog", Icon: NewspaperIcon },
] as const;

/**
 * Global command palette opened with ⌘K / Ctrl+K. Lets the user jump to any
 * section or kick off a search, all from the keyboard. Mounted once in the
 * locale layout.
 */
export function CommandPalette() {
  const t = useTranslations();
  const tNav = useTranslations("nav");
  const router = useRouter();
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // ⌘K / Ctrl+K toggles the palette from anywhere.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.isComposing && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Reset query and active index whenever the palette closes (by any means).
  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  // Move focus into the search field once the dialog has opened.
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const trimmed = query.trim();
  const destinations = useMemo(() => {
    const q = trimmed.toLowerCase();
    return COMMAND_DESTINATIONS.filter((d) => !q || tNav(d.labelKey).toLowerCase().includes(q));
  }, [trimmed, tNav]);

  // Flat item list: an optional "search for X" action, then matching routes.
  const items = useMemo(() => {
    const list: Array<{ key: string; run: () => void; render: () => React.ReactNode }> = [];
    if (trimmed) {
      list.push({
        key: "search",
        run: () => router.push({ pathname: "/search", query: { q: trimmed } }),
        render: () => (
          <>
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="flex-1 truncate">{t("command.searchFor", { query: trimmed })}</span>
          </>
        ),
      });
    }
    for (const d of destinations) {
      list.push({
        key: d.href,
        run: () => router.push(d.href),
        render: () => (
          <>
            <d.Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="flex-1 truncate">{tNav(d.labelKey)}</span>
          </>
        ),
      });
    }
    return list;
  }, [trimmed, destinations, router, t, tNav]);

  // Keep the highlighted row valid as the list shrinks/grows.
  useEffect(() => {
    setActiveIndex((i) => Math.min(i, Math.max(0, items.length - 1)));
  }, [items.length]);

  useEffect(() => {
    if (!open) return;
    optionRefs.current[activeIndex]?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, open]);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  const activate = useCallback(
    (index: number) => {
      const item = items[index];
      if (!item) return;
      close();
      item.run();
    },
    [items, close],
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (items.length === 0 ? 0 : (i + 1) % items.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (items.length === 0 ? 0 : (i - 1 + items.length) % items.length));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(Math.max(0, items.length - 1));
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      activate(activeIndex);
    }
  };

  const activeDescendantId = items[activeIndex] ? `${listboxId}-option-${activeIndex}` : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-[12vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <DialogTitle className="sr-only">{t("command.title")}</DialogTitle>
        <div className="flex items-center gap-2 border-b px-3">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <Input
            ref={inputRef}
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeDescendantId}
            aria-label={t("command.placeholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t("command.placeholder")}
            className="h-11 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
          />
        </div>
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            {t("command.empty")}
          </p>
        ) : (
          <div
            id={listboxId}
            role="listbox"
            aria-label={t("command.title")}
            className="max-h-[min(20rem,55dvh)] overflow-y-auto p-1.5"
          >
            {items.map((item, index) => (
              <button
                key={item.key}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
                id={`${listboxId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => activate(index)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors",
                  index === activeIndex ? "bg-muted text-foreground" : "text-foreground/80",
                )}
              >
                {item.render()}
                {index === activeIndex ? (
                  <CornerDownLeftIcon
                    className="size-3.5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                ) : null}
              </button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
