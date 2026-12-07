export type ParticleRuntimeInput = {
  viewportWidth: number;
  devicePixelRatio: number;
  requestedQuantity: number;
  reducedMotion: boolean;
};

export type ParticleRuntimeConfig = {
  enabled: boolean;
  quantity: number;
  dpr: number;
  frameSkip: number;
};

/**
 * Scales particle count, canvas backing DPR, and frame cadence based on device
 * viewport and reduced-motion preference to preserve mobile GPU/battery life.
 */
export function resolveMobileParticleConfig(input: ParticleRuntimeInput): ParticleRuntimeConfig {
  if (input.reducedMotion) {
    return {
      enabled: false,
      quantity: 0,
      dpr: 1,
      frameSkip: 1,
    };
  }

  const safeDpr = Number.isFinite(input.devicePixelRatio) ? Math.max(input.devicePixelRatio, 1) : 1;
  const safeQty = Math.max(0, Math.round(input.requestedQuantity));

  if (input.viewportWidth > 0 && input.viewportWidth < 768) {
    return {
      enabled: true,
      quantity: Math.min(safeQty, 28),
      dpr: Math.min(safeDpr, 1.5),
      frameSkip: 2,
    };
  }

  return {
    enabled: true,
    quantity: safeQty,
    dpr: Math.min(safeDpr, 2),
    frameSkip: 1,
  };
}
