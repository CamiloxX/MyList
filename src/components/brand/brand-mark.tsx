import { cn } from "@/lib/utils";

/**
 * MyList square app icon mark (`/iconomylist.png`). The file already includes
 * smooth rounded corners so no clipping is applied here.
 */
export function BrandMark({ size = 64, className }: { size?: number; className?: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: server-component-friendly and avoids next/image sizing quirks for the brand mark
    <img
      src="/iconomylist.png"
      alt="MyList"
      width={size}
      height={size}
      decoding="async"
      className={cn("object-contain", className)}
      style={{ width: size, height: size }}
    />
  );
}

/**
 * Full illustrated smiling-fox sticker logo with the "MyList" lettering
 * (`/logo-mylist-full.png`). Used across the desktop sidebar, auth brand
 * panel, and mobile auth headers.
 */
export function BrandLogo({ height = 76, className }: { height?: number; className?: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: server-component-friendly and preserves intrinsic sticker aspect ratio
    <img
      src="/logo-mylist-full.png"
      alt="MyList"
      height={height}
      decoding="async"
      className={cn("w-auto object-contain", className)}
      style={{ height }}
    />
  );
}

/**
 * "my" + coral-rose "list" wordmark, using the display font (Bricolage Grotesque).
 *
 * Variants:
 * - `auto` (default): adapts to the surrounding theme — `text-foreground`
 *   for "my", coral-rose `#FD5765` (`--color-brand-bright`) for "list".
 * - `on-brand`: explicit warm cream `#FEF7E4` "my" + coral-rose `#FD5765`
 *   "list" — for placement on the dark/purple brand panels.
 */
export function Wordmark({
  size = 26,
  variant = "auto",
  className,
}: {
  size?: number;
  variant?: "auto" | "on-brand";
  className?: string;
}) {
  const isOnBrand = variant === "on-brand";
  return (
    <span
      className={cn(
        "font-display font-extrabold leading-none",
        !isOnBrand && "text-foreground",
        className,
      )}
      style={{
        ...(isOnBrand ? { color: "#FEF7E4" } : undefined),
        fontSize: size,
        letterSpacing: "-0.04em",
      }}
    >
      my
      <span style={{ color: isOnBrand ? "#FD5765" : "var(--color-brand-bright)" }}>list</span>
    </span>
  );
}
