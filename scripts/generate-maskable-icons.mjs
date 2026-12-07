// One-off generator for PWA maskable icons. Android masks icons to circles or
// squircles whose outer ~9-10% edge gets cropped, so the peeking fox sits inside
// an 88% safe scale vertically anchored at 91.4% of the canvas height over an
// opaque background (#6A0DB6, matching apple-icon.png and manifest theme_color)
// so its paws rest flush on the masked bottom rim. Re-run if the logo changes:
//   node scripts/generate-maskable-icons.mjs
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

// sharp is not a direct dependency — it ships with Next inside the pnpm
// store, so resolve it from there instead of adding a dep for a one-off.
const require = createRequire(
  path.join(ROOT, "node_modules", ".pnpm", "sharp@0.34.5", "node_modules", "sharp", "package.json"),
);
const sharp = require("sharp");
const SOURCE = path.join(ROOT, "src", "app", "apple-icon.png");
const BACKGROUND = "#6A0DB6";
// Logo occupies 88% width/height and anchors its bottom edge at 91.4% so the
// paws sit right at Android's adaptive circle/squircle bottom boundary without
// clipping the coral toes or leaving a floating purple gap.
const SAFE_ZONE = 0.88;
const BOTTOM_ANCHOR = 0.914;

const source = await readFile(SOURCE);

for (const size of [192, 512]) {
  const logoSize = Math.round(size * SAFE_ZONE);
  const logo = await sharp(source)
    .resize(logoSize, logoSize, { fit: "contain", background: BACKGROUND })
    .toBuffer();

  const leftOffset = Math.round((size - logoSize) / 2);
  const topOffset = Math.round(size * BOTTOM_ANCHOR) - logoSize;
  const out = path.join(ROOT, "public", `icon-maskable-${size}.png`);

  await sharp({
    create: { width: size, height: size, channels: 4, background: BACKGROUND },
  })
    .composite([{ input: logo, top: topOffset, left: leftOffset }])
    .png()
    .toFile(out);

  console.log(`wrote ${out}`);
}
