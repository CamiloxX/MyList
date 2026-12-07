import { getTranslations } from "next-intl/server";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Contextual skeleton for the library. Mirrors the mobile list shell below md
 * and the full DesktopLibrary v2 layout (Topbar + 8-column poster grid + genre
 * pills) from md up so navigation causes zero layout jump.
 */
export default async function LibraryLoading() {
  const t = await getTranslations("common");

  return (
    <div role="status" aria-label={t("loading")}>
      {/* Mobile skeleton */}
      <div className="flex flex-col gap-6 md:hidden">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-44" />
            <Skeleton className="h-4 w-56" />
          </div>
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>

        <Skeleton className="h-10 w-full rounded-lg" />

        <div className="flex gap-2">
          {Array.from({ length: 4 }).map((_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder, no reorder
            <Skeleton key={index} className="h-8 w-20 rounded-full" />
          ))}
        </div>

        <ul className="flex flex-col gap-3">
          {Array.from({ length: 5 }).map((_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder, no reorder
            <li key={index} className="flex gap-4 rounded-xl border bg-card p-3">
              <Skeleton className="aspect-[2/3] w-20 shrink-0 rounded-md" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-3 w-1/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* Desktop v2 skeleton matching Topbar + 8-column poster grid + Genres */}
      <div className="-m-6 hidden flex-col md:flex">
        <div className="flex items-center gap-4 border-b bg-background/80 px-4 py-3 lg:px-6">
          <div className="flex shrink-0 items-center gap-1.5">
            <Skeleton className="h-8 w-28 rounded-full" />
            <Skeleton className="h-8 w-24 rounded-full" />
          </div>
          <div className="flex flex-1 justify-center">
            <Skeleton className="h-9 w-full max-w-md rounded-lg" />
          </div>
          <Skeleton className="h-8 w-24 shrink-0 rounded-full" />
        </div>

        <div className="flex flex-1 flex-col gap-10 px-4 py-6 lg:px-6">
          <section className="flex flex-col gap-4">
            <Skeleton className="h-6 w-36" />
            <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8">
              {Array.from({ length: 16 }).map((_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder, no reorder
                <li key={index} className="flex flex-col gap-2">
                  <Skeleton className="aspect-[2/3] w-full rounded-xl" />
                  <Skeleton className="h-3.5 w-4/5" />
                  <Skeleton className="h-3 w-1/3" />
                </li>
              ))}
            </ul>
          </section>

          <section className="flex flex-col gap-4">
            <Skeleton className="h-6 w-24" />
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 6 }).map((_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: skeleton placeholder, no reorder
                <Skeleton key={index} className="h-8 w-20 rounded-full" />
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
