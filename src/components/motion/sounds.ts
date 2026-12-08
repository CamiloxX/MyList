"use client";

import { useCallback, useEffect, useState } from "react";

const INTRO_MP3 = "/sounds/mylist-intro.mp3";
const INTRO_WAV = "/sounds/mylist-intro.wav";

export const MYLIST_SOUND_MUTED_KEY = "mylist:sound-muted";
export const MYLIST_SOUND_VOLUME_KEY = "mylist:sound-volume";
export const DEFAULT_INTRO_SOUND_VOLUME = 0.78;

let cachedIntroAudio: HTMLAudioElement | null = null;

export function clampSoundVolume(v: number): number {
  if (!Number.isFinite(v)) return DEFAULT_INTRO_SOUND_VOLUME;
  return Math.max(0, Math.min(1, v));
}

export function getMyListSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MYLIST_SOUND_MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setMyListSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MYLIST_SOUND_MUTED_KEY, muted ? "1" : "0");
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function getMyListSoundVolume(): number {
  if (typeof window === "undefined") return DEFAULT_INTRO_SOUND_VOLUME;
  try {
    const raw = window.localStorage.getItem(MYLIST_SOUND_VOLUME_KEY);
    return raw == null ? DEFAULT_INTRO_SOUND_VOLUME : clampSoundVolume(Number.parseFloat(raw));
  } catch {
    return DEFAULT_INTRO_SOUND_VOLUME;
  }
}

export function setMyListSoundVolume(volume: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MYLIST_SOUND_VOLUME_KEY, String(clampSoundVolume(volume)));
  } catch {
    // Ignore storage errors in private browsing
  }
}

function getIntroAudio(basePath = ""): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (cachedIntroAudio) return cachedIntroAudio;

  const audio = new Audio(`${basePath}${INTRO_MP3}`);
  audio.preload = "auto";
  audio.addEventListener(
    "error",
    () => {
      if (!audio.src.endsWith(".wav")) {
        audio.src = `${basePath}${INTRO_WAV}`;
      }
    },
    { once: true },
  );
  cachedIntroAudio = audio;
  return audio;
}

export function preloadMyListIntroSound(basePath = ""): void {
  getIntroAudio(basePath);
}

export interface PlayIntroSoundOptions {
  volume?: number;
  force?: boolean;
  basePath?: string;
}

/**
 * Plays the MyList startup sound cleanly.
 * Returns true if playback started, or false quietly if muted or blocked by
 * browser cold-load autoplay rules (never throws unhandled rejections).
 */
export async function playMyListIntroSound(options: PlayIntroSoundOptions = {}): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!options.force && getMyListSoundMuted()) return false;

  const base = getIntroAudio(options.basePath ?? "");
  if (!base) return false;

  const volume = clampSoundVolume(options.volume ?? getMyListSoundVolume());
  if (volume <= 0) return false;

  try {
    const instance = base.cloneNode(true) as HTMLAudioElement;
    instance.volume = volume;
    instance.currentTime = 0;
    await instance.play();
    return true;
  } catch {
    return false;
  }
}

export function useMyListIntroSound(basePath = "") {
  const [muted, setMutedState] = useState<boolean>(false);
  const [volume, setVolumeState] = useState<number>(DEFAULT_INTRO_SOUND_VOLUME);

  useEffect(() => {
    setMutedState(getMyListSoundMuted());
    setVolumeState(getMyListSoundVolume());
    preloadMyListIntroSound(basePath);
  }, [basePath]);

  const setMuted = useCallback((next: boolean) => {
    setMutedState(next);
    setMyListSoundMuted(next);
  }, []);

  const toggleMuted = useCallback(() => {
    setMutedState((prev) => {
      const next = !prev;
      setMyListSoundMuted(next);
      return next;
    });
  }, []);

  const setVolume = useCallback((next: number) => {
    const v = clampSoundVolume(next);
    setVolumeState(v);
    setMyListSoundVolume(v);
  }, []);

  const playIntro = useCallback(
    (overrideVolume?: number) =>
      playMyListIntroSound({
        volume: overrideVolume ?? volume,
        force: false,
        basePath,
      }),
    [volume, basePath],
  );

  return {
    muted,
    volume,
    setMuted,
    toggleMuted,
    setVolume,
    playIntro,
  };
}
