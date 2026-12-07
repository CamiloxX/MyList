import type { MetadataRoute } from "next";

/**
 * PWA manifest. The default locale strings live here because the manifest is
 * a single global resource — per-locale variants would need separate routes.
 * Spanish is the app's default locale, so we use it.
 *
 * The `purpose: "any"` variants declare explicit 192x192 and 512x512 icons
 * (plus a fallback `sizes: "any"`) with the peeking fox's paws anchored flush
 * to the bottom edge. The `maskable` variants anchor the fox at 91.4% height
 * over #6A0DB6 so Android's circle/squircle masks frame the paws right at the
 * bottom rim without floating (regenerate with scripts/generate-maskable-icons.mjs).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MyList",
    short_name: "MyList",
    description: "Tu biblioteca personal de películas, series y anime.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#6A0DB6",
    theme_color: "#6A0DB6",
    lang: "es",
    icons: [
      {
        src: "/icon-192.png?v=9",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/iconomylist.png?v=9",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/iconomylist.png?v=9",
        sizes: "any",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-maskable-192.png?v=9",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon-maskable-512.png?v=9",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
