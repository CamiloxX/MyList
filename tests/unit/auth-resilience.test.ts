import { describe, expect, it } from "vitest";
import { isStaleDeploymentError } from "@/features/auth/utils";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";

describe("isStaleDeploymentError", () => {
  it("detects Next.js stale Server Action errors", () => {
    expect(
      isStaleDeploymentError(
        new Error(
          'Server Action "40ff356e16640a1be3fca4031db5e307192655ade6" was not found on the server.',
        ),
      ),
    ).toBe(true);
    expect(isStaleDeploymentError(new Error("Failed to find Server Action"))).toBe(true);
    expect(isStaleDeploymentError(new Error("ChunkLoadError: Loading chunk 8758 failed"))).toBe(
      true,
    );
  });

  it("does not misclassify ordinary network errors as stale deployments", () => {
    expect(isStaleDeploymentError(new TypeError("Failed to fetch"))).toBe(false);
    expect(isStaleDeploymentError(null)).toBe(false);
  });
});

describe("poster URL guards", () => {
  it("normalizes valid HTTP(S) URLs and drops invalid ones", () => {
    expect(normalizePosterSrc(" https://image.tmdb.org/t/p/w342/abc.jpg ")).toBe(
      "https://image.tmdb.org/t/p/w342/abc.jpg",
    );
    expect(normalizePosterSrc("")).toBeNull();
    expect(normalizePosterSrc("   ")).toBeNull();
    expect(normalizePosterSrc("not-a-url")).toBeNull();
    expect(normalizePosterSrc("javascript:alert(1)")).toBeNull();
  });

  it("recognizes optimizable remotePatterns vs non-allowlisted or HTTP hosts", () => {
    expect(isNextImageOptimizable("https://image.tmdb.org/t/p/w342/abc.jpg")).toBe(true);
    expect(
      isNextImageOptimizable("https://s4.anilist.co/file/anilistcdn/media/anime/cover/1.jpg"),
    ).toBe(true);
    expect(isNextImageOptimizable("https://img.anili.st/media/1")).toBe(true);
    expect(isNextImageOptimizable("https://cdn.myanimelist.net/images/anime/1/1.jpg")).toBe(true);
    expect(isNextImageOptimizable("https://example.com/poster.jpg")).toBe(false);
    expect(isNextImageOptimizable("http://image.tmdb.org/t/p/w342/abc.jpg")).toBe(false);
  });
});
