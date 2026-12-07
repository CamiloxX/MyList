import { Skeleton } from "@/components/ui/skeleton";

const CHIP_KEYS = ["c1", "c2", "c3"] as const;
const CAST_CARD_KEYS = ["a1", "a2", "a3", "a4", "a5", "a6"] as const;

/**
 * CLS-free loading fallback for `<TitleCreditsSection />` inside `<Suspense>`.
 */
export function TitleCreditsSkeleton() {
  return (
    <section aria-hidden="true" className="flex min-w-0 max-w-full flex-col gap-5">
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-28" />
          <div className="flex flex-wrap gap-1.5">
            {CHIP_KEYS.slice(0, 2).map((key) => (
              <Skeleton key={key} className="h-8 w-32 rounded-xl" />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-28" />
          <div className="flex flex-wrap gap-1.5">
            {CHIP_KEYS.map((key) => (
              <Skeleton key={key} className="h-8 w-28 rounded-xl" />
            ))}
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <Skeleton className="h-6 w-40" />
        <div className="-mx-1 flex max-w-full gap-3 overflow-hidden px-1 pb-2">
          {CAST_CARD_KEYS.map((key) => (
            <div key={key} className="flex w-28 shrink-0 flex-col gap-2 sm:w-32">
              <Skeleton className="aspect-[3/4] w-full rounded-xl" />
              <div className="flex flex-col gap-1">
                <Skeleton className="h-3.5 w-4/5" />
                <Skeleton className="h-3 w-3/5" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
