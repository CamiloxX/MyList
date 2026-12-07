// One-off generator for PWA maskable icons. Android masks icons to circles or
// squircles, so the logo must sit inside a ~88% safe zone over an opaque
// background (#6B0FB3, matching the icon's outer purple). Re-run if the logo changes:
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
const BACKGROUND = "#6B0FB3";
// Logo occupies 88% of the canvas; the outer rim stays comfortably inside Android's 80% safe circle.
const SAFE_ZONE = 0.88;

const source = await readFile(SOURCE);

for (const size of [192, 512]) {
  const logoSize = Math.round(size * SAFE_ZONE);
  const logo = await sharp(source)
    .resize(logoSize, logoSize, { fit: "contain", background: BACKGROUND })
    .toBuffer();

  const offset = Math.round((size - logoSize) / 2);
  const out = path.join(ROOT, "public", `icon-maskable-${size}.png`);

  await sharp({
    create: { width: size, height: size, channels: 4, background: BACKGROUND },
  })
    .composite([{ input: logo, top: offset, left: offset }])
    .png()
    .toFile(out);

  console.log(`wrote ${out}`);
}
