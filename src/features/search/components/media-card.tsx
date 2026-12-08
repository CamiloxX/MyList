import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ProvidersRow } from "@/features/discover/components/providers-row";
import { RatingsBadge } from "@/features/discover/components/ratings-badge";
import { AddToLibraryButton } from "@/features/library/components/add-to-library-button";
import { PosterTransitionLink } from "@/features/library/components/poster-transition-link";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import type { OmdbRatings } from "@/lib/omdb/schemas";
import { tmdbImage } from "@/lib/tmdb/client";
import type { WatchProvidersForTitle } from "@/lib/tmdb/discover";
import { type TmdbSearchResult, tmdbOriginalTitle, tmdbTitle, tmdbYear } from "@/lib/tmdb/search";
import { cn } from "@/lib/utils";

export async function MediaCard({
  item,
  ratings,
  providers,
  alreadyAdded = false,
}: {
  item: TmdbSearchResult;
  /** Optional OMDb ratings (RT / IMDb / Meta). Discover passes them; Search omits. */
  ratings?: OmdbRatings | null;
  /** Streaming-provider availability for the active region. Discover only. */
  providers?: WatchProvidersForTitle | null;
  /** When true, the Add button renders as already-added and is disabled. */
  alreadyAdded?: boolean;
}) {
  const title = tmdbTitle(item);
  const originalTitle = tmdbOriginalTitle(item);
  const year = tmdbYear(item);
  const poster = tmdbImage(item.poster_path, "w342");
  const posterSrc = normalizePosterSrc(poster);
  const overview = item.overview?.trim();
  const detailHref = `/library/title/tmdb/${item.media_type}/${item.id}`;
  const t = await getTranslations();

  return (
    <article className="flex gap-4 rounded-xl border bg-card p-3 shadow-sm">
      <PosterTransitionLink
        href={detailHref}
        className="group relative aspect-[2/3] w-24 shrink-0 overflow-hidden rounded-md bg-muted"
      >
        {posterSrc ? (
          <Image
            src={posterSrc}
            alt={t("posters.alt", { title })}
            fill
            sizes="96px"
            unoptimized={!isNextImageOptimizable(posterSrc)}
            className="object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
            {t("common.noPoster")}
          </div>
        )}
      </PosterTransitionLink>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <header className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="min-w-0 max-w-full truncate text-base font-medium">
              <PosterTransitionLink
                href={detailHref}
                className="transition-colors hover:text-primary hover:underline"
              >
                {title}
              </PosterTransitionLink>
            </h3>
            <Badge variant="secondary">{t(`kinds.${item.media_type}`)}</Badge>
            {year ? <span className="text-sm text-muted-foreground">{year}</span> : null}
          </div>
          {originalTitle && originalTitle !== title ? (
            <p className="truncate text-xs text-muted-foreground">{originalTitle}</p>
          ) : null}
        </header>
        {ratings ? <RatingsBadge ratings={ratings} /> : null}
        {providers ? <ProvidersRow data={providers} /> : null}
        {overview ? <p className="line-clamp-3 text-sm text-muted-foreground">{overview}</p> : null}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          <AddToLibraryButton
            source="tmdb"
            sourceId={String(item.id)}
            kind={item.media_type}
            title={title}
            originalTitle={originalTitle}
            posterUrl={poster}
            year={year}
            genres={item.genre_ids ?? []}
            rawMetadata={item}
            alreadyAdded={alreadyAdded}
          />
          <PosterTransitionLink
            href={detailHref}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            {t("discover.viewDetail")}
          </PosterTransitionLink>
        </div>
      </div>
    </article>
  );
}
