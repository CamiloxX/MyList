import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

const FILTER_PILL_KEYS = ["all", "watched", "inLibrary", "unseen"] as const;
const WORK_CARD_KEYS = [
  "w1",
  "w2",
  "w3",
  "w4",
  "w5",
  "w6",
  "w7",
  "w8",
  "w9",
  "w10",
  "w11",
  "w12",
] as const;

/**
 * Contextual skeleton for /credits/[source]/[entityKind]/[entityId] matching
 * CreditEntityView's hero profile/studio header, progress box, and poster grid.
 */
export default async function CreditEntityLoading() {
  const t = await getTranslations("common");

  return (
    <div
      role="status"
      aria-label={t("loading")}
      className="mx-auto flex w-full max-w-7xl flex-col gap-8"
    >
      <Skeleton className="h-8 w-40 rounded-md" />

      <div className="grid grid-cols-1 gap-6 rounded-2xl border bg-card/60 p-5 shadow-xs sm:p-7 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-center">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <Skeleton className="aspect-[3/4] w-28 shrink-0 rounded-2xl sm:w-32" />
          <div className="flex min-w-0 flex-1 flex-col gap-2.5">
            <div className="flex items-center gap-2">
              <Skeleton className="h-5 w-20 rounded-md" />
              <Skeleton className="h-4 w-44" />
            </div>
            <Skeleton className="h-8 w-64 max-w-full" />
            <Skeleton className="h-4 w-full max-w-2xl" />
            <Skeleton className="h-4 w-5/6 max-w-xl" />
            <Skeleton className="h-4 w-2/3 max-w-md" />
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border bg-background/80 p-4">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-10" />
          </div>
          <Skeleton className="h-2 w-full rounded-full" />
          <Skeleton className="h-3.5 w-40" />
        </div>
      </div>

      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-7 w-40" />
          <div className="flex flex-wrap gap-1.5">
            {FILTER_PILL_KEYS.map((key) => (
              <Skeleton key={key} className="h-7 w-24 rounded-full" />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {WORK_CARD_KEYS.map((key) => (
            <div key={key} className="flex flex-col gap-2">
              <Skeleton className="aspect-[2/3] w-full rounded-xl" />
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
