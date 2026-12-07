import { getTranslations } from "next-intl/server";
import { Wordmark } from "@/components/brand/brand-mark";
import { cn } from "@/lib/utils";

type Props = {
  /** Optional custom message; defaults to common.loading translation. */
  message?: string;
  /** Adds extra vertical spacing for full-page contexts. */
  fullScreen?: boolean;
};

/**
 * Branded loading state shown by Next.js suspense boundaries (loading.tsx).
 * Pure SSR-rendered 3-poster cinematic fan + crisp Wordmark + indeterminate
 * gliding bar, so loading states render instantaneously with zero client
 * animation runtime overhead.
 */
export async function LoadingScreen({ message, fullScreen = false }: Props) {
  const t = await getTranslations("common");
  const label = message ?? t("loading");

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex w-full select-none flex-col items-center justify-center gap-5",
        fullScreen ? "min-h-[80vh]" : "min-h-[55vh]",
      )}
    >
      <div aria-hidden className="relative flex h-28 w-36 items-center justify-center">
        <span className="pointer-events-none absolute h-20 w-24 rounded-full bg-primary/12 blur-2xl" />

        <div className="mylist-loader-card-left absolute flex h-16 w-11 flex-col justify-end rounded-lg border border-border/80 bg-card/90 p-1.5 shadow-sm">
          <span className="h-1 w-6 rounded-full bg-muted" />
          <span className="mt-1 h-1 w-4 rounded-full bg-muted/70" />
        </div>

        <div className="mylist-loader-card-right absolute flex h-16 w-11 flex-col justify-end rounded-lg border border-border/80 bg-card/90 p-1.5 shadow-sm">
          <span className="h-1 w-6 rounded-full bg-muted" />
          <span className="mt-1 h-1 w-4 rounded-full bg-muted/70" />
        </div>

        <div className="mylist-loader-card-center mylist-skeleton relative z-10 flex h-20 w-14 flex-col items-center justify-center rounded-xl border border-primary/25 bg-card shadow-md">
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-b from-primary/10 via-transparent to-primary/5" />
          <span className="relative flex size-7 items-center justify-center rounded-full bg-primary/12 text-primary">
            <svg
              aria-hidden
              role="presentation"
              focusable="false"
              width="12"
              height="12"
              viewBox="0 0 12 12"
              className="translate-x-[0.5px]"
            >
              <path
                d="M3.4 2.2C3.4 1.6 4.1 1.2 4.6 1.6L9.8 5.1C10.3 5.4 10.3 6.2 9.8 6.5L4.6 10C4.1 10.4 3.4 10 3.4 9.4V2.2Z"
                fill="currentColor"
              />
            </svg>
          </span>
          <span className="relative mt-2 h-1 w-7 rounded-full bg-primary/25" />
        </div>
      </div>

      <div className="flex flex-col items-center gap-2.5">
        <Wordmark size={24} />
        <div aria-hidden className="h-1 w-32 overflow-hidden rounded-full bg-muted">
          <div className="mylist-loader-bar h-full w-1/2 origin-left rounded-full bg-primary" />
        </div>
        <p className="text-xs font-medium tracking-wide text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}
