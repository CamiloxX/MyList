import { Skeleton } from "@/components/ui/skeleton";

const CARD_KEYS = ["s1", "s2", "s3", "s4", "s5", "s6"] as const;

/**
 * CLS-free horizontal skeleton matching `<SimilarTitlesSection />`.
 */
export function SimilarTitlesSkeleton() {
  return (
    <section aria-hidden="true" className="flex min-w-0 max-w-full flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Skeleton className="h-6 w-44" />
        <Skeleton className="h-3.5 w-64" />
      </div>
      <div className="-mx-1 flex max-w-full gap-3 overflow-hidden px-1 pb-2">
        {CARD_KEYS.map((key) => (
          <div key={key} className="flex w-32 shrink-0 flex-col gap-2 sm:w-36">
            <Skeleton className="aspect-[2/3] w-full rounded-xl" />
            <div className="flex flex-col gap-1">
              <Skeleton className="h-3.5 w-4/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
