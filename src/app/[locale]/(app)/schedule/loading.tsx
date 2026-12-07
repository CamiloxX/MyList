import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

const KIND_PILL_KEYS = ["all", "tv", "anime", "movie"] as const;
const DAY_PILL_KEYS = ["all", "d0", "d1", "d2", "d3", "d4", "d5", "d6"] as const;
const CARD_ROW_KEYS = ["c1", "c2", "c3", "c4"] as const;

/**
 * Contextual skeleton for /schedule matching ScheduleView's header, filter chips,
 * 7-day rolling strip, and two 2-column release grids.
 */
export default async function ScheduleLoading() {
  const t = await getTranslations("common");

  return (
    <div
      role="status"
      aria-label={t("loading")}
      className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-8 w-36 rounded-md" />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {KIND_PILL_KEYS.map((key) => (
            <Skeleton key={key} className="h-7 w-20 rounded-full" />
          ))}
        </div>

        <div className="flex gap-2 overflow-hidden pb-1">
          {DAY_PILL_KEYS.map((key) => (
            <Skeleton key={key} className="h-16 w-[76px] shrink-0 rounded-xl" />
          ))}
        </div>
      </div>

      <section className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-3.5 w-64" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CARD_ROW_KEYS.slice(0, 2).map((key) => (
            <Skeleton key={key} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4 border-t pt-6">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-6 w-52" />
          <Skeleton className="h-3.5 w-72" />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {CARD_ROW_KEYS.map((key) => (
            <Skeleton key={key} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
      </section>
    </div>
  );
}
