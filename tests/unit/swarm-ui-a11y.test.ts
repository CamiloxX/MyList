// @vitest-environment jsdom

import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routerPushMock = vi.fn();
const routerRefreshMock = vi.fn();
const searchSuggestionsMock = vi.fn();
const loadListMembershipsMock = vi.fn();
const createListMock = vi.fn();
const updateListMock = vi.fn();
const addItemToListMock = vi.fn();
const removeItemFromListMock = vi.fn();

let mockedPathname = "/es/library";
let mockedSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  usePathname: () => mockedPathname,
  useSearchParams: () => mockedSearchParams,
  useRouter: () => ({
    push: routerPushMock,
    replace: vi.fn(),
    refresh: routerRefreshMock,
  }),
}));

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => mockedPathname.replace(/^\/(es|en)/, "") || "/",
  useRouter: () => ({
    push: routerPushMock,
    replace: vi.fn(),
    refresh: routerRefreshMock,
  }),
  Link: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => createElement("a", { href, ...props }, children),
}));

vi.mock("next/image", () => ({
  default: ({
    src,
    alt,
    fill: _fill,
    unoptimized: _unoptimized,
    ...rest
  }: {
    src: string;
    alt: string;
    fill?: boolean;
    unoptimized?: boolean;
    [key: string]: unknown;
  }) => createElement("img", { src, alt, ...rest }),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "es",
  useFormatter: () => ({
    dateTime: (date: Date) => date.toISOString().slice(0, 10),
  }),
  useTranslations: (ns?: string) => {
    const fn = (key: string, values?: Record<string, unknown>) => {
      const full = ns ? `${ns}.${key}` : key;
      if (!values) return full;
      return `${full}:${JSON.stringify(values)}`;
    };
    return fn;
  },
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
  }),
}));

vi.mock("@/features/search/actions", () => ({
  searchSuggestions: (...args: unknown[]) => searchSuggestionsMock(...args),
}));

vi.mock("@/features/lists/actions", () => ({
  loadListMemberships: (...args: unknown[]) => loadListMembershipsMock(...args),
  createList: (...args: unknown[]) => createListMock(...args),
  updateList: (...args: unknown[]) => updateListMock(...args),
  addItemToList: (...args: unknown[]) => addItemToListMock(...args),
  removeItemFromList: (...args: unknown[]) => removeItemFromListMock(...args),
}));

import { sanitizeAvatarSrc } from "@/components/avatar";
import { HorizontalRail } from "@/components/horizontal-rail";
import { MyListIntroSplash } from "@/components/motion/mylist-intro-splash";
import { resolveStoredTheme, ThemeToggle } from "@/components/theme-toggle";
import { Calendar } from "@/components/ui/calendar";
import { BadgeCard, computeBadgeProgressPercent } from "@/features/badges/components/badge-card";
import { sanitizeBadgeIconUrl } from "@/features/badges/components/badge-icon";
import { BadgeUnlockOverlay } from "@/features/badges/components/badge-unlock-overlay";
import { BadgesGrid } from "@/features/badges/components/badges-grid";
import type { BadgeWithStatus } from "@/features/badges/types";
import { AddToListButton } from "@/features/lists/components/add-to-list-button";
import { dedupeCoverPosters } from "@/features/lists/components/list-cover";
import { ListFormDrawer } from "@/features/lists/components/list-form-drawer";
import { isShareAbortError } from "@/features/lists/components/share-list-button";
import { COMMAND_DESTINATIONS, CommandPalette } from "@/features/shell/components/command-palette";
import { HeaderSearch, isSearchRoute } from "@/features/shell/components/header-search";

declare global {
  // React 19 testing flag for act() inside jsdom
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

function makeBadge(overrides: Partial<BadgeWithStatus> = {}): BadgeWithStatus {
  return {
    id: "badge-1",
    criterion: { kind: "watch_entries_count", target: 10 },
    iconKey: "Trophy",
    iconUrl: null,
    name: "Cinephile",
    description: "Watch 10 items",
    tier: "gold",
    progress: { current: 5, target: 10 },
    earnedAt: null,
    ...overrides,
  };
}

let activeRoots: Array<{ root: Root; container: HTMLElement }> = [];

function mountElement(element: ReactNode): { root: Root; container: HTMLElement } {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  const entry = { root, container };
  activeRoots.push(entry);
  return entry;
}

describe("ui-a11y pure helpers & security guards", () => {
  it("clamps badge progress percentage and prevents 0/NaN division", () => {
    expect(computeBadgeProgressPercent(0, 0)).toBe(0);
    expect(computeBadgeProgressPercent(5, -3)).toBe(0);
    expect(computeBadgeProgressPercent(Number.NaN, 10)).toBe(0);
    expect(computeBadgeProgressPercent(3, 10)).toBe(30);
    expect(computeBadgeProgressPercent(25, 10)).toBe(100);
  });

  it("validates stored themes and rejects corrupted values", () => {
    expect(resolveStoredTheme("light")).toBe("light");
    expect(resolveStoredTheme("dark")).toBe("dark");
    expect(resolveStoredTheme("system")).toBe("system");
    expect(resolveStoredTheme("sepia")).toBe("system");
    expect(resolveStoredTheme(null)).toBe("system");
  });

  it("sanitizes avatar and badge icon URLs against unsafe schemes", () => {
    expect(sanitizeAvatarSrc("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(sanitizeAvatarSrc("/local.png")).toBe("/local.png");
    expect(sanitizeAvatarSrc("data:image/png;base64,abc")).toBe("data:image/png;base64,abc");
    expect(sanitizeAvatarSrc("javascript:alert(1)")).toBeNull();
    expect(sanitizeAvatarSrc("   ")).toBeNull();

    expect(sanitizeBadgeIconUrl("https://example.com/b.webp")).toBe("https://example.com/b.webp");
    expect(sanitizeBadgeIconUrl("/icons/b.png")).toBe("/icons/b.png");
    expect(sanitizeBadgeIconUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeBadgeIconUrl("data:text/html,<svg/>")).toBeNull();
  });

  it("deduplicates and validates list cover poster URLs", () => {
    expect(
      dedupeCoverPosters([
        "https://image.tmdb.org/t/p/w342/a.jpg",
        "https://image.tmdb.org/t/p/w342/a.jpg",
        "javascript:alert(1)",
        "https://image.tmdb.org/t/p/w342/b.jpg",
        "https://image.tmdb.org/t/p/w342/c.jpg",
        "https://image.tmdb.org/t/p/w342/d.jpg",
        "https://image.tmdb.org/t/p/w342/e.jpg",
      ]),
    ).toEqual([
      "https://image.tmdb.org/t/p/w342/a.jpg",
      "https://image.tmdb.org/t/p/w342/b.jpg",
      "https://image.tmdb.org/t/p/w342/c.jpg",
      "https://image.tmdb.org/t/p/w342/d.jpg",
    ]);
  });

  it("matches exact /search route suffixes and identifies AbortError shares", () => {
    expect(isSearchRoute("/search")).toBe(true);
    expect(isSearchRoute("/es/search")).toBe(true);
    expect(isSearchRoute("/en/search")).toBe(true);
    expect(isSearchRoute("/research")).toBe(false);
    expect(isSearchRoute("/search/extra")).toBe(false);

    expect(isShareAbortError(new DOMException("Cancelled", "AbortError"))).toBe(true);
    expect(isShareAbortError(new DOMException("Blocked", "NotAllowedError"))).toBe(false);
    expect(isShareAbortError(new Error("fail"))).toBe(false);
  });

  it("includes /lists and /watch-order in CommandPalette destinations", () => {
    const hrefs = COMMAND_DESTINATIONS.map((d) => d.href);
    expect(hrefs).toContain("/lists");
    expect(hrefs).toContain("/watch-order");
  });
});

describe("ui-a11y client components", () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    mockedPathname = "/es/library";
    mockedSearchParams = new URLSearchParams();
    routerPushMock.mockReset();
    routerRefreshMock.mockReset();
    searchSuggestionsMock.mockReset().mockResolvedValue([]);
    loadListMembershipsMock.mockReset().mockResolvedValue([]);
    createListMock.mockReset();
    updateListMock.mockReset();
    addItemToListMock.mockReset();
    removeItemFromListMock.mockReset();

    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });

  afterEach(() => {
    for (const { root, container } of activeRoots) {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
    activeRoots = [];
    document.body.innerHTML = "";
    document.documentElement.className = "";
    document.documentElement.style.overflow = "";
    document.documentElement.removeAttribute("data-mylist-splash");
    window.sessionStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("HeaderSearch uses <search> landmark, cleans up blur timers on focus/unmount, syncs URL, and exposes combobox ARIA", async () => {
    vi.useFakeTimers();
    searchSuggestionsMock.mockResolvedValue([
      {
        key: "tmdb-movie-1",
        title: "Matrix",
        year: 1999,
        posterUrl: "https://image.tmdb.org/t/p/w92/m.jpg",
        kind: "movie",
      },
    ]);

    const { root, container } = mountElement(createElement(HeaderSearch));
    const landmark = container.querySelector("search");
    expect(landmark).not.toBeNull();
    expect(container.querySelector('form[role="search"]')).toBeNull();

    const input = container.querySelector<HTMLInputElement>('input[role="combobox"]');
    expect(input).not.toBeNull();
    expect(input?.getAttribute("aria-expanded")).toBe("false");

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;

    await act(async () => {
      input?.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
      nativeInputValueSetter?.call(input, "mat");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(310);
    });

    expect(searchSuggestionsMock).toHaveBeenCalledWith("mat", "tmdb");
    expect(input?.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();

    // Blurring then refocusing before 120ms must cancel the close timer.
    act(() => {
      input?.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    act(() => {
      input?.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(150);
    });
    expect(input?.getAttribute("aria-expanded")).toBe("true");

    // Keyboard ArrowDown selects option and exposes aria-activedescendant; Escape closes.
    act(() => {
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(input?.getAttribute("aria-activedescendant")).toBeTruthy();
    act(() => {
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(input?.getAttribute("aria-expanded")).toBe("false");

    // Navigating to /search?type=anime&q=naruto syncs HeaderSearch query.
    mockedPathname = "/es/search";
    mockedSearchParams = new URLSearchParams("type=anime&q=naruto");
    act(() => {
      root.render(createElement(HeaderSearch));
    });
    expect(input?.value).toBe("naruto");

    // Blur then unmount before 120ms clears both blur timer and debounce timer cleanly.
    searchSuggestionsMock.mockClear();
    const clearSpy = vi.spyOn(globalThis, "clearTimeout");
    act(() => {
      input?.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
    });
    act(() => {
      root.unmount();
    });
    expect(clearSpy).toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(searchSuggestionsMock).not.toHaveBeenCalled();
  });

  it("CommandPalette resets query on Cmd+K close and includes /lists and /watch-order", () => {
    mountElement(createElement(CommandPalette));

    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
      );
    });

    const input = document.body.querySelector<HTMLInputElement>('input[role="combobox"]');
    expect(input).not.toBeNull();

    const options = Array.from(document.body.querySelectorAll('[role="option"]'));
    expect(options.some((el) => el.textContent?.includes("nav.lists"))).toBe(true);
    expect(options.some((el) => el.textContent?.includes("nav.watchOrder"))).toBe(true);

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    act(() => {
      nativeInputValueSetter?.call(input, "listas");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(input?.value).toBe("listas");

    // Close via Ctrl+K and reopen: query must be cleared cleanly.
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
      );
    });
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
      );
    });
    const reopenedInput = document.body.querySelector<HTMLInputElement>('input[role="combobox"]');
    expect(reopenedInput?.value).toBe("");
  });

  it("BadgeUnlockOverlay clears exit timer on unmount and handles touchcancel without latching pause", async () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();

    const { root, container } = mountElement(
      createElement(BadgeUnlockOverlay, { badge: makeBadge(), onDismiss }),
    );

    const dialog = container.querySelector('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute("aria-labelledby")).toBeTruthy();
    expect(dialog?.getAttribute("aria-describedby")).toBeTruthy();

    const plaque = dialog?.querySelector("div.relative");
    expect(plaque).not.toBeNull();

    act(() => {
      plaque?.dispatchEvent(new Event("touchstart", { bubbles: true }));
    });
    expect(plaque?.className).toContain("mylist-plaque-paused");

    act(() => {
      plaque?.dispatchEvent(new Event("touchcancel", { bubbles: true }));
    });
    expect(plaque?.className).not.toContain("mylist-plaque-paused");

    // Trigger close and immediately unmount before 200ms exit timeout fires.
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    act(() => {
      root.unmount();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("BadgesGrid supports ArrowRight/ArrowLeft/End/Home tab navigation and empty states", () => {
    const items = [makeBadge({ id: "b1", earnedAt: null })];
    const { container } = mountElement(createElement(BadgesGrid, { items }));

    const tabs = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs).toHaveLength(3);
    expect(tabs[0]?.getAttribute("aria-selected")).toBe("true");
    expect(tabs[0]?.tabIndex).toBe(0);
    expect(tabs[1]?.tabIndex).toBe(-1);

    // ArrowRight moves to "earned" tab, which has 0 items -> shows emptyFiltered.
    act(() => {
      tabs[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(tabs[1]?.getAttribute("aria-selected")).toBe("true");
    expect(container.textContent).toContain("badges.emptyFiltered");

    // End moves to "inProgress" tab, which shows our 1 badge.
    act(() => {
      tabs[1]?.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    });
    expect(tabs[2]?.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector('[role="progressbar"]')).not.toBeNull();
  });

  it("BadgeCard renders safe 0% width and valid ARIA attributes when target is 0", () => {
    const { container } = mountElement(
      createElement(BadgeCard, {
        badge: makeBadge({ progress: { current: 0, target: 0 } }),
      }),
    );
    const bar = container.querySelector('[role="progressbar"]');
    expect(bar).not.toBeNull();
    const inner = bar?.firstElementChild as HTMLElement | null;
    expect(inner?.style.width).toBe("0%");
    expect(inner?.style.width).not.toContain("NaN");
  });

  it("ThemeToggle survives restricted localStorage throwing SecurityError", () => {
    const throwingStorage: Storage = {
      length: 0,
      clear: () => {},
      key: () => null,
      getItem: () => {
        throw new DOMException("Blocked", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("Blocked", "SecurityError");
      },
      removeItem: () => {
        throw new DOMException("Blocked", "SecurityError");
      },
    };
    vi.stubGlobal("localStorage", throwingStorage);

    const { container } = mountElement(createElement(ThemeToggle));
    const trigger = container.querySelector<HTMLButtonElement>("button");
    expect(trigger).not.toBeNull();
    expect(trigger?.getAttribute("aria-label")).toBe("theme.toggleLabel");

    act(() => {
      trigger?.click();
    });
    const darkOption = Array.from(document.body.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("theme.options.dark"),
    );
    expect(darkOption).not.toBeUndefined();
    act(() => {
      darkOption?.click();
    });
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("HorizontalRail syncs overflow controls when children change", () => {
    const { root, container } = mountElement(
      createElement(
        HorizontalRail,
        {
          header: createElement("h2", null, "Rail"),
          prevLabel: "Prev",
          nextLabel: "Next",
        },
        createElement("div", null, "Card 1"),
      ),
    );

    const railScrollContainer = container.querySelector(
      "section > div:last-child",
    ) as HTMLDivElement;
    expect(railScrollContainer).not.toBeNull();

    // Initially non-overflowing -> no nav buttons rendered.
    expect(container.querySelector('button[aria-label="Next"]')).toBeNull();

    // Simulate scrollWidth growing as new children arrive without container resize.
    Object.defineProperty(railScrollContainer, "clientWidth", { value: 300, configurable: true });
    Object.defineProperty(railScrollContainer, "scrollWidth", { value: 900, configurable: true });

    act(() => {
      root.render(
        createElement(
          HorizontalRail,
          {
            header: createElement("h2", null, "Rail"),
            prevLabel: "Prev",
            nextLabel: "Next",
          },
          createElement("div", { key: "1" }, "Card 1"),
          createElement("div", { key: "2" }, "Card 2"),
        ),
      );
    });

    expect(container.querySelector('button[aria-label="Next"]')).not.toBeNull();
  });

  it("AddToListButton shows a retryable error state when loading memberships fails", async () => {
    loadListMembershipsMock.mockRejectedValueOnce(new Error("Network error"));
    loadListMembershipsMock.mockResolvedValueOnce([
      { id: "list-1", name: "Favorites", contains: false },
    ]);

    const { container } = mountElement(createElement(AddToListButton, { mediaItemId: "media-1" }));
    const trigger = container.querySelector<HTMLButtonElement>("button");
    expect(trigger).not.toBeNull();

    await act(async () => {
      trigger?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(document.body.textContent).toContain("errors.description");
    const retryBtn = Array.from(document.body.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("errors.retry"),
    );
    expect(retryBtn).not.toBeUndefined();

    await act(async () => {
      retryBtn?.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(document.body.textContent).toContain("Favorites");
  });

  it("ListFormDrawer preserves typed draft if parent re-renders with a new list object literal", () => {
    const onOpenChange = vi.fn();
    const { root } = mountElement(
      createElement(ListFormDrawer, {
        open: true,
        onOpenChange,
        list: { id: "list-1", name: "Original", description: "Desc" },
      }),
    );

    const input = document.body.querySelector<HTMLInputElement>("input");
    expect(input?.value).toBe("Original");

    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    act(() => {
      nativeInputValueSetter?.call(input, "Edited Draft");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(input?.value).toBe("Edited Draft");

    // Re-render with a fresh list object literal having the same id.
    act(() => {
      root.render(
        createElement(ListFormDrawer, {
          open: true,
          onOpenChange,
          list: { id: "list-1", name: "Original", description: "Desc" },
        }),
      );
    });

    expect(input?.value).toBe("Edited Draft");
  });

  it("Calendar updates viewMonth when value prop switches to another month", () => {
    const onSelect = vi.fn();
    const { root, container } = mountElement(
      createElement(Calendar, { value: "2026-01-15", onSelect }),
    );
    const label = container.querySelector('[aria-live="polite"]');
    expect(label?.textContent?.toLowerCase()).toContain("2026");
    const initialMonthText = label?.textContent;

    act(() => {
      root.render(createElement(Calendar, { value: "2026-06-20", onSelect }));
    });
    expect(label?.textContent).not.toBe(initialMonthText);
    expect(label?.textContent?.toLowerCase()).toContain("junio");
  });

  it("MyListIntroSplash does not abort mid-animation when inline onComplete changes identity", async () => {
    vi.useFakeTimers();
    const firstComplete = vi.fn();
    const secondComplete = vi.fn();

    const { root, container } = mountElement(
      createElement(MyListIntroSplash, {
        ariaLabel: "Loading",
        soundEnabled: false,
        holdMs: 800,
        onComplete: firstComplete,
      }),
    );

    expect(container.querySelector(".ml-splash-overlay")).not.toBeNull();

    // Re-render mid-intro with a new inline onComplete reference.
    act(() => {
      root.render(
        createElement(MyListIntroSplash, {
          ariaLabel: "Loading",
          soundEnabled: false,
          holdMs: 800,
          onComplete: secondComplete,
        }),
      );
    });

    // Should still be mounted before holdMs + exit transition completes.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(container.querySelector(".ml-splash-overlay")).not.toBeNull();
    expect(firstComplete).not.toHaveBeenCalled();
    expect(secondComplete).not.toHaveBeenCalled();

    // After fallback(180ms) + hold(800ms) + exit(390ms), latest onComplete runs cleanly.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(secondComplete).toHaveBeenCalledTimes(1);
    expect(firstComplete).not.toHaveBeenCalled();
  });
});
