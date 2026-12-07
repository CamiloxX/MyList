import { describe, expect, it } from "vitest";
import { resolveMobileParticleConfig } from "@/components/ui/particles-config";
import { isMobileUserAgent } from "@/lib/device";

describe("resolveMobileParticleConfig", () => {
  it("disables particles cleanly when reducedMotion is enabled", () => {
    expect(
      resolveMobileParticleConfig({
        viewportWidth: 390,
        devicePixelRatio: 3,
        requestedQuantity: 90,
        reducedMotion: true,
      }),
    ).toEqual({
      enabled: false,
      quantity: 0,
      dpr: 1,
      frameSkip: 1,
    });
  });

  it("caps particle count, DPR, and frame cadence on mobile viewports (<768px)", () => {
    expect(
      resolveMobileParticleConfig({
        viewportWidth: 390,
        devicePixelRatio: 3,
        requestedQuantity: 90,
        reducedMotion: false,
      }),
    ).toEqual({
      enabled: true,
      quantity: 28,
      dpr: 1.5,
      frameSkip: 2,
    });
  });

  it("preserves desktop quantity and caps DPR at 2 on wide screens", () => {
    expect(
      resolveMobileParticleConfig({
        viewportWidth: 1280,
        devicePixelRatio: 2.5,
        requestedQuantity: 90,
        reducedMotion: false,
      }),
    ).toEqual({
      enabled: true,
      quantity: 90,
      dpr: 2,
      frameSkip: 1,
    });
  });
});

describe("isMobileUserAgent", () => {
  it("identifies iPhone and Android mobile user agents", () => {
    expect(
      isMobileUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
      ),
    ).toBe(true);
    expect(
      isMobileUserAgent(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe(true);
  });

  it("keeps desktop and tablet user agents on the wide experience", () => {
    expect(
      isMobileUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
      ),
    ).toBe(false);
    expect(isMobileUserAgent(null)).toBe(false);
  });
});
