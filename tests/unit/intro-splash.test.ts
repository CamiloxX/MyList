import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildPrePaintSplashSkipScript,
  computeEffectiveSplashHoldMs,
  MYLIST_INTRO_STORAGE_KEY,
} from "@/components/motion/mylist-intro-splash";
import {
  clampSoundVolume,
  DEFAULT_INTRO_SOUND_VOLUME,
  getMyListSoundMuted,
  getMyListSoundVolume,
  MYLIST_SOUND_MUTED_KEY,
  MYLIST_SOUND_VOLUME_KEY,
  setMyListSoundMuted,
  setMyListSoundVolume,
} from "@/components/motion/sounds";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("intro splash utilities", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("clamps volume between 0 and 1 and falls back for non-finite inputs", () => {
    expect(clampSoundVolume(-0.4)).toBe(0);
    expect(clampSoundVolume(0)).toBe(0);
    expect(clampSoundVolume(0.55)).toBe(0.55);
    expect(clampSoundVolume(1)).toBe(1);
    expect(clampSoundVolume(2.5)).toBe(1);
    expect(clampSoundVolume(Number.NaN)).toBe(DEFAULT_INTRO_SOUND_VOLUME);
    expect(clampSoundVolume(Number.POSITIVE_INFINITY)).toBe(DEFAULT_INTRO_SOUND_VOLUME);
  });

  it("returns safe defaults when window is undefined (SSR)", () => {
    expect(getMyListSoundMuted()).toBe(false);
    expect(getMyListSoundVolume()).toBe(DEFAULT_INTRO_SOUND_VOLUME);
    expect(() => setMyListSoundMuted(true)).not.toThrow();
    expect(() => setMyListSoundVolume(0.5)).not.toThrow();
  });

  it("persists sound mute and clamped volume in localStorage", () => {
    const localStorage = createMemoryStorage();
    vi.stubGlobal("window", { localStorage });

    expect(getMyListSoundMuted()).toBe(false);
    setMyListSoundMuted(true);
    expect(localStorage.getItem(MYLIST_SOUND_MUTED_KEY)).toBe("1");
    expect(getMyListSoundMuted()).toBe(true);
    setMyListSoundMuted(false);
    expect(localStorage.getItem(MYLIST_SOUND_MUTED_KEY)).toBe("0");
    expect(getMyListSoundMuted()).toBe(false);

    setMyListSoundVolume(1.4);
    expect(localStorage.getItem(MYLIST_SOUND_VOLUME_KEY)).toBe("1");
    expect(getMyListSoundVolume()).toBe(1);

    setMyListSoundVolume(0.42);
    expect(getMyListSoundVolume()).toBe(0.42);
  });

  it("caps splash hold duration cleanly when prefers-reduced-motion is enabled", () => {
    expect(computeEffectiveSplashHoldMs(1380, false)).toBe(1380);
    expect(computeEffectiveSplashHoldMs(1380, true)).toBe(650);
    expect(computeEffectiveSplashHoldMs(480, true)).toBe(480);
  });

  it("generates synchronous pre-paint sessionStorage skip script with JSON-escaped key", () => {
    const script = buildPrePaintSplashSkipScript(MYLIST_INTRO_STORAGE_KEY);
    expect(script).toContain('"mylist:intro-shown"');
    expect(script).toContain('sessionStorage.getItem("mylist:intro-shown")==="1"');
    expect(script).toContain('setAttribute("data-mylist-splash","skip")');

    const escaped = buildPrePaintSplashSkipScript('custom"key');
    expect(escaped).toContain('"custom\\"key"');
  });
});
