import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Contextual skeleton for /discover: header, filter tabs, and two poster rows
 * so navigating to Discover keeps the visual rhythm without a jarring spinner.
 */
export default async function DiscoverLoading() {
  const t = await getTranslations("common");

  return (
    <div role="status" aria-label={t("loading")} className="flex flex-col gap-6 lg:px-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>

      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 4 }).map((_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder, no reorder
          <Skeleton key={index} className="h-9 w-24 rounded-lg" />
        ))}
      </div>

      {Array.from({ length: 2 }).map((_, sectionIndex) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder, no reorder
        <section key={sectionIndex} className="flex flex-col gap-3">
          <Skeleton className="h-6 w-44" />
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7">
            {Array.from({ length: 7 }).map((_, cardIndex) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder, no reorder
              <li key={cardIndex} className="flex flex-col gap-2">
                <Skeleton className="aspect-[2/3] w-full rounded-xl" />
                <Skeleton className="h-3.5 w-3/4" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
