"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import type { BadgeDefinition } from "../types";
import { BadgeUnlockOverlay } from "./badge-unlock-overlay";

type Celebrate = (badges: BadgeDefinition[]) => void;

type QueuedBadge = {
  instanceId: number;
  badge: BadgeDefinition;
};

type QueueState = {
  items: QueuedBadge[];
  batchTotal: number;
  batchShown: number;
};

const BadgeCelebrationContext = createContext<Celebrate | null>(null);

/**
 * Wraps the authenticated app shell so any descendant client component can
 * trigger the "badge unlocked" trophy ceremony via `useBadgeCelebrate`.
 *
 * Multiple badges queued by a single action play sequentially with batch
 * position metadata (`1 / N`) and monotonic instance IDs so replaying the same
 * badge twice still cleanly re-mounts the ceremony.
 */
export function BadgeCelebrationProvider({ children }: { children: React.ReactNode }) {
  const nextInstanceIdRef = useRef(1);
  const [state, setState] = useState<QueueState>({
    items: [],
    batchTotal: 0,
    batchShown: 0,
  });

  const celebrate = useCallback<Celebrate>((badges) => {
    if (badges.length === 0) return;
    const additions: QueuedBadge[] = badges.map((badge) => ({
      instanceId: nextInstanceIdRef.current++,
      badge,
    }));
    setState((prev) => {
      if (prev.items.length === 0) {
        return {
          items: additions,
          batchTotal: additions.length,
          batchShown: 1,
        };
      }
      return {
        items: [...prev.items, ...additions],
        batchTotal: prev.batchTotal + additions.length,
        batchShown: prev.batchShown,
      };
    });
  }, []);

  const dismissCurrent = useCallback(() => {
    setState((prev) => {
      const rest = prev.items.slice(1);
      if (rest.length === 0) {
        return { items: [], batchTotal: 0, batchShown: 0 };
      }
      return {
        items: rest,
        batchTotal: prev.batchTotal,
        batchShown: prev.batchShown + 1,
      };
    });
  }, []);

  const current = state.items[0];
  const queuePosition =
    current && state.batchTotal > 1
      ? { current: state.batchShown, total: state.batchTotal }
      : undefined;

  return (
    <BadgeCelebrationContext.Provider value={celebrate}>
      {children}
      {current ? (
        <BadgeUnlockOverlay
          key={current.instanceId}
          badge={current.badge}
          queuePosition={queuePosition}
          onDismiss={dismissCurrent}
        />
      ) : null}
    </BadgeCelebrationContext.Provider>
  );
}

const NOOP: Celebrate = () => {};

export function useBadgeCelebrate(): Celebrate {
  const ctx = useContext(BadgeCelebrationContext);
  // Soft-fail: returning a no-op when the provider is missing keeps the calling
  // form/button working even if it's rendered outside the (app) shell.
  return ctx ?? NOOP;
}
