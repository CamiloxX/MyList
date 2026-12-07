export type CarouselStepInput = {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
  direction: -1 | 1;
  loop: boolean;
  /** Smaller step fraction (0.46) for gentle auto-advance vs larger (0.68) for manual button clicks. */
  stepFraction?: number;
};

/**
 * Computes the next horizontal scrollLeft offset for a scrollable card rail.
 * Returns `null` when content does not overflow or when already at an edge with `loop: false`.
 */
export function computeNextCarouselScrollLeft(input: CarouselStepInput): number | null {
  const maxScroll = input.scrollWidth - input.clientWidth;
  if (maxScroll <= 4 || input.clientWidth <= 0) return null;

  const fraction = input.stepFraction ?? 0.68;
  const step = Math.max(156, Math.round(input.clientWidth * fraction));

  if (input.direction === 1) {
    if (input.scrollLeft >= maxScroll - 8) {
      return input.loop ? 0 : null;
    }
    return Math.min(maxScroll, input.scrollLeft + step);
  }

  if (input.scrollLeft <= 8) {
    return input.loop ? maxScroll : null;
  }
  return Math.max(0, input.scrollLeft - step);
}
