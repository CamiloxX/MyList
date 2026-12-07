import { CheckCircle2Icon, SparklesIcon, StarIcon } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import { cn } from "@/lib/utils";
import { getSimilarTitles } from "../queries";

type SimilarTitlesSectionProps = {
  source: string;
  kind: string;
  sourceId: string;
};

/**
 * Renders a horizontal carousel of recommended / similar titles underneath a
 * title detail or preview page, indicating which items already live in the
 * user's library. Returns null when no recommendations exist.
 */
export async function SimilarTitlesSection({ source, kind, sourceId }: SimilarTitlesSectionProps) {
  const items = await getSimilarTitles(source, kind, sourceId);
  if (items.length === 0) return null;

  const t = await getTranslations();

  return (
    <section className="flex min-w-0 max-w-full flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <SparklesIcon className="size-4 text-primary" aria-hidden />
          <h2 className="text-lg font-semibold tracking-tight">{t("similar.title")}</h2>
        </div>
        <p className="text-xs text-muted-foreground">{t("similar.subtitle")}</p>
      </div>

      <div className="scrollbar-subtle -mx-1 flex max-w-full snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2">
        {items.map((item) => {
          const posterSrc = normalizePosterSrc(item.posterUrl);
          const status = item.libraryItem?.status ?? null;

          return (
            <Link
              key={item.key}
              href={item.href}
              className="group flex w-32 shrink-0 snap-start flex-col gap-2 sm:w-36"
            >
              <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl border bg-muted shadow-xs">
                {posterSrc ? (
                  <Image
                    src={posterSrc}
                    alt={item.title}
                    fill
                    sizes="(min-width: 640px) 144px, 128px"
                    unoptimized={!isNextImageOptimizable(posterSrc)}
                    className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-2 text-center text-xs text-muted-foreground">
                    {t("common.noPoster")}
                  </div>
                )}

                {status ? (
                  <span
                    className={cn(
                      "absolute top-2 left-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold shadow-sm backdrop-blur-sm",
                      status === "watched"
                        ? "bg-emerald-600/90 text-white"
                        : status === "watching"
                          ? "bg-primary/90 text-primary-foreground"
                          : "bg-background/90 text-foreground",
                    )}
                  >
                    {status === "watched" ? (
                      <CheckCircle2Icon className="size-3" aria-hidden />
                    ) : null}
                    {t(`statuses.${status}`)}
                  </span>
                ) : null}

                {item.score ? (
                  <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums backdrop-blur-xs">
                    <StarIcon className="size-3 fill-amber-400 text-amber-400" aria-hidden />
                    {item.score}
                  </span>
                ) : null}
              </div>

              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="line-clamp-2 text-xs font-semibold leading-snug group-hover:text-primary">
                  {item.title}
                </span>
                {item.year ? (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {item.year}
                  </span>
                ) : null}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
