"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import {
  ReviewCelebrationOverlay,
  type ReviewCelebrationPayload,
} from "./review-celebration-overlay";

type ReviewCelebrateInput = Omit<ReviewCelebrationPayload, "id">;
type CelebrateReviewFn = (input: ReviewCelebrateInput) => boolean;

const ReviewCelebrationContext = createContext<CelebrateReviewFn | null>(null);

/**
 * Mounts inside the authenticated app shell so logging a watch entry / review
 * can show its full-screen confirmation animation even after the logging
 * Drawer unmounts, and trigger any `onComplete` callback (such as badge unlock
 * celebrations) sequentially when dismissed.
 */
export function ReviewCelebrationProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<ReviewCelebrationPayload[]>([]);
  const nextIdRef = useRef(0);

  const celebrate = useCallback<CelebrateReviewFn>((input) => {
    nextIdRef.current += 1;
    const id = `review-${nextIdRef.current}`;
    setQueue((q) => [...q, { ...input, id }]);
    return true;
  }, []);

  const current = queue[0];

  const dismissCurrent = useCallback(() => {
    const dismissed = queue[0];
    setQueue((q) => q.slice(1));
    dismissed?.onComplete?.();
  }, [queue]);

  return (
    <ReviewCelebrationContext.Provider value={celebrate}>
      {children}
      {current ? (
        <ReviewCelebrationOverlay key={current.id} review={current} onDismiss={dismissCurrent} />
      ) : null}
    </ReviewCelebrationContext.Provider>
  );
}

/**
 * Triggers the animated review confirmation popup when inside `AppLayout`.
 * Returns `false` if rendered outside the provider so callers can gracefully
 * fall back to a standard toast.
 */
export function useReviewCelebrate(): CelebrateReviewFn {
  const ctx = useContext(ReviewCelebrationContext);
  return ctx ?? (() => false);
}
