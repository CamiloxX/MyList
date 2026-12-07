import { describe, expect, it } from "vitest";
import { computeNextCarouselScrollLeft } from "@/components/horizontal-rail-math";

describe("computeNextCarouselScrollLeft", () => {
  it("returns null when rail content does not overflow", () => {
    expect(
      computeNextCarouselScrollLeft({
        scrollLeft: 0,
        clientWidth: 600,
        scrollWidth: 600,
        direction: 1,
        loop: true,
      }),
    ).toBeNull();
    expect(
      computeNextCarouselScrollLeft({
        scrollLeft: 0,
        clientWidth: 600,
        scrollWidth: 603,
        direction: 1,
        loop: false,
      }),
    ).toBeNull();
  });

  it("advances forward and backward by stepFraction clamped to rail bounds", () => {
    expect(
      computeNextCarouselScrollLeft({
        scrollLeft: 0,
        clientWidth: 500,
        scrollWidth: 1400,
        direction: 1,
        loop: true,
        stepFraction: 0.46,
      }),
    ).toBe(230);

    expect(
      computeNextCarouselScrollLeft({
        scrollLeft: 750,
        clientWidth: 500,
        scrollWidth: 1400,
        direction: 1,
        loop: false,
      }),
    ).toBe(900);

    expect(
      computeNextCarouselScrollLeft({
        scrollLeft: 200,
        clientWidth: 500,
        scrollWidth: 1400,
        direction: -1,
        loop: false,
      }),
    ).toBe(0);
  });

  it("wraps around at boundaries only when loop is true", () => {
    expect(
      computeNextCarouselScrollLeft({
        scrollLeft: 896,
        clientWidth: 500,
        scrollWidth: 1400,
        direction: 1,
        loop: true,
      }),
    ).toBe(0);

    expect(
      computeNextCarouselScrollLeft({
        scrollLeft: 896,
        clientWidth: 500,
        scrollWidth: 1400,
        direction: 1,
        loop: false,
      }),
    ).toBeNull();

    expect(
      computeNextCarouselScrollLeft({
        scrollLeft: 4,
        clientWidth: 500,
        scrollWidth: 1400,
        direction: -1,
        loop: true,
      }),
    ).toBe(900);

    expect(
      computeNextCarouselScrollLeft({
        scrollLeft: 4,
        clientWidth: 500,
        scrollWidth: 1400,
        direction: -1,
        loop: false,
      }),
    ).toBeNull();
  });
});
