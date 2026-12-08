import { Film, HelpCircle } from "lucide-react";
import { StreamingBrandIcon } from "@/features/discover/components/streaming-brand-icon";
import { cn } from "@/lib/utils";
import type { Platform } from "../schemas";

const SIZE_CLASS = {
  sm: "size-5 text-[0.65rem]",
  md: "size-6 text-xs",
  lg: "size-8 text-sm",
} as const;

const VECTOR_PLATFORMS = new Set<Platform>([
  "Netflix",
  "Prime Video",
  "Disney+",
  "HBO Max",
  "Apple TV+",
  "Crunchyroll",
  "YouTube",
]);

export function PlatformIcon({
  platform,
  size = "md",
  className,
}: {
  platform: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  if (VECTOR_PLATFORMS.has(platform as Platform)) {
    return (
      <StreamingBrandIcon
        name={platform}
        className={cn(SIZE_CLASS[size], "rounded-md", className)}
      />
    );
  }

  const isCine = platform === "Cine";

  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md leading-none",
        SIZE_CLASS[size],
        isCine
          ? "bg-zinc-800 text-amber-300"
          : "bg-zinc-300 text-zinc-700 dark:bg-zinc-600 dark:text-zinc-200",
        className,
      )}
    >
      {isCine ? <Film className="size-3.5" /> : <HelpCircle className="size-3.5" />}
    </span>
  );
}
