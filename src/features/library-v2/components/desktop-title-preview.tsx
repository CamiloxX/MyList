import { InfoIcon, MonitorPlayIcon, StarIcon } from "lucide-react";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { TitleCreditsSection, TitleCreditsSkeleton } from "@/features/credits";
import { AnimeProvidersRow } from "@/features/discover/components/anime-providers-row";
import { ProvidersRow } from "@/features/discover/components/providers-row";
import { RatingsBadge } from "@/features/discover/components/ratings-badge";
import { AddToLibraryButton } from "@/features/library/components/add-to-library-button";
import { NextEpisodeCard } from "@/features/library/components/next-episode-card";
import { SeasonsCollapsible } from "@/features/library/components/seasons-collapsible";
import { TrailerButton } from "@/features/library/components/trailer-button";
import { TitleComments } from "@/features/title-comments/components/title-comments";
import { redirect } from "@/i18n/navigation";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import { hasAnyExternalRating } from "@/lib/ratings/parsers";
import { createClient } from "@/lib/supabase/server";
import { tmdbImage } from "@/lib/tmdb/images";
import { cn } from "@/lib/utils";
import { loadTitlePreview } from "../preview-data";
import { PreviewBackButton } from "./preview-back-button";
import { WatchOrderSection } from "./watch-order-section";

const SOURCES = new Set(["tmdb", "anilist"]);
const KINDS = new Set(["movie", "tv", "anime"]);

/**
 * Title preview for a recommendation/discover/search result. If the user
 * already has the title, redirects to the full library detail; otherwise shows
 * its full info (synopsis, trailer, seasons, streaming providers, airing/next
 * episode, RT/IMDb, franchise watch order, and community comments) with a
 * one-click add action that transitions straight into library tracking.
 */
export async function DesktopTitlePreview({
  locale,
  source,
  kind,
  sourceId,
}: {
  locale: string;
  source: string;
  kind: string;
  sourceId: string;
}) {
  if (!SOURCES.has(source) || !KINDS.has(kind)) notFound();
  const src = source as "tmdb" | "anilist";
  const knd = kind as "movie" | "tv" | "anime";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Already in the library? Send them to the real detail view instead.
  if (user) {
    const { data: existing } = await supabase
      .from("media_items")
      .select("id")
      .eq("user_id", user.id)
      .eq("source", src)
      .eq("source_id", sourceId)
      .eq("kind", knd)
      .maybeSingle();
    if (existing) {
      redirect({ href: `/library/${existing.id}`, locale });
    }
  }

  const preview = await loadTitlePreview(src, knd, sourceId);
  if (!preview) notFound();

  const hasExternalRatings = hasAnyExternalRating(preview.ratings);
  const [t, format] = await Promise.all([getTranslations(), getFormatter()]);
  const backdropSrc = normalizePosterSrc(preview.backdropUrl);
  const posterSrc = normalizePosterSrc(preview.posterUrl);
  const isSeries = preview.kind === "tv" || preview.kind === "anime";

  let nextEpisodeCode: string | null = null;
  let nextEpisodeDate: string | null = null;
  let nextEpisodeTime: string | null = null;
  if (preview.nextEpisode?.airDateIso) {
    if (preview.nextEpisode.seasonNumber != null && preview.nextEpisode.episodeNumber != null) {
      nextEpisodeCode = t("library.detail.nextEpisode.tvCode", {
        season: preview.nextEpisode.seasonNumber,
        episode: preview.nextEpisode.episodeNumber,
      });
    } else if (preview.nextEpisode.episodeNumber != null) {
      nextEpisodeCode = t("library.detail.nextEpisode.animeCode", {
        episode: preview.nextEpisode.episodeNumber,
      });
    }
    const airDate = new Date(preview.nextEpisode.airDateIso);
    nextEpisodeDate = format.dateTime(airDate, {
      weekday: "short",
      day: "numeric",
      month: "short",
      timeZone: "America/Bogota",
    });
    if (preview.nextEpisode.hasExactTime) {
      nextEpisodeTime = format.dateTime(airDate, {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "America/Bogota",
      });
    }
  }

  const detailRows: Array<[string, string]> = [
    [t("libraryV2.detail.labelType"), t(`kinds.${preview.kind}`)],
    ...(preview.year
      ? [[t("libraryV2.detail.labelYear"), String(preview.year)] as [string, string]]
      : []),
    ...(preview.originalTitle && preview.originalTitle !== preview.title
      ? [[t("libraryV2.detail.labelOriginalTitle"), preview.originalTitle] as [string, string]]
      : []),
    ...(preview.airing !== "unknown" && isSeries
      ? [
          [t("libraryV2.detail.labelStatus"), t(`library.detail.airing.${preview.airing}`)] as [
            string,
            string,
          ],
        ]
      : []),
    ...(preview.seasonCount
      ? [[t("libraryV2.detail.labelSeasons"), String(preview.seasonCount)] as [string, string]]
      : []),
    ...(preview.episodeCount
      ? [[t("libraryV2.detail.labelEpisodes"), String(preview.episodeCount)] as [string, string]]
      : []),
    ...(preview.runtimeMinutes
      ? [
          [
            t("libraryV2.detail.labelRuntime"),
            t("libraryV2.detail.minutesValue", { minutes: preview.runtimeMinutes }),
          ] as [string, string],
        ]
      : []),
    ...(preview.score
      ? [[t("libraryV2.detail.labelScore"), `${preview.score} / 10`] as [string, string]]
      : []),
  ];

  return (
    <div className="flex flex-col">
      <header className="relative isolate overflow-hidden rounded-2xl">
        {backdropSrc ? (
          <div className="pointer-events-none absolute inset-0 z-0" aria-hidden>
            <Image
              src={backdropSrc}
              alt=""
              fill
              sizes="100vw"
              unoptimized={!isNextImageOptimizable(backdropSrc)}
              className="object-cover object-top"
              priority
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/75 to-background/10" />
            <div className="absolute inset-0 bg-gradient-to-r from-background/70 via-transparent to-background/40" />
          </div>
        ) : posterSrc ? (
          <div className="pointer-events-none absolute inset-0 z-0" aria-hidden>
            <Image
              src={posterSrc}
              alt=""
              fill
              sizes="100vw"
              unoptimized={!isNextImageOptimizable(posterSrc)}
              className="scale-125 object-cover blur-2xl"
              priority
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/85 to-background/40" />
            <div className="absolute inset-0 [background:radial-gradient(circle_at_78%_12%,color-mix(in_oklab,var(--primary)_28%,transparent),transparent_55%)]" />
          </div>
        ) : (
          <div className="absolute inset-0 z-0 bg-card" aria-hidden />
        )}

        <div className="relative z-10 mx-auto w-full max-w-7xl px-6 pt-6 lg:px-10">
          <PreviewBackButton label={t("common.back")} />
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-6 px-6 pb-10 pt-24 sm:flex-row sm:items-end sm:pt-40 lg:px-10">
          <div className="relative aspect-[2/3] w-40 shrink-0 overflow-hidden rounded-xl border bg-muted shadow-2xl sm:w-48">
            {posterSrc ? (
              <Image
                src={posterSrc}
                alt={t("posters.alt", { title: preview.title })}
                fill
                sizes="(min-width: 640px) 192px, 160px"
                unoptimized={!isNextImageOptimizable(posterSrc)}
                className="object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                {t("common.noPoster")}
              </div>
            )}
            {preview.nextEpisode?.airDateIso && nextEpisodeDate ? (
              <NextEpisodeCard
                airDateIso={preview.nextEpisode.airDateIso}
                episodeCode={nextEpisodeCode}
                dateLabel={nextEpisodeDate}
                timeLabel={nextEpisodeTime}
              />
            ) : null}
          </div>

          <div className="flex min-w-0 flex-col gap-3 pb-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              {t("libraryV2.detail.notInLibrary")}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{t(`kinds.${preview.kind}`)}</Badge>
              {preview.airing !== "unknown" && isSeries ? (
                <Badge
                  variant="secondary"
                  className={cn(
                    "border-transparent",
                    preview.airing === "airing" &&
                      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                    preview.airing === "upcoming" && "bg-sky-500/15 text-sky-700 dark:text-sky-300",
                    preview.airing === "ended" && "bg-muted text-muted-foreground",
                  )}
                >
                  {t(`library.detail.airing.${preview.airing}`)}
                </Badge>
              ) : null}
              {preview.genreNames.slice(0, 4).map((g) => (
                <Badge key={g} variant="outline" className="bg-background/40 backdrop-blur">
                  {g}
                </Badge>
              ))}
            </div>
            <h1 className="text-4xl font-bold tracking-tight drop-shadow-sm sm:text-5xl">
              {preview.title}
            </h1>
            {preview.originalTitle && preview.originalTitle !== preview.title ? (
              <p className="text-sm text-muted-foreground">{preview.originalTitle}</p>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {!hasExternalRatings && preview.score ? (
                <span className="flex items-center gap-1 font-semibold text-amber-500">
                  <StarIcon className="size-4 fill-current" aria-hidden />
                  {preview.score}
                </span>
              ) : null}
              {preview.year ? <span>{preview.year}</span> : null}
              {preview.seasonCount ? (
                <>
                  <span aria-hidden>·</span>
                  <span>{t("libraryV2.seasons", { count: preview.seasonCount })}</span>
                </>
              ) : null}
              {preview.episodeCount ? (
                <>
                  <span aria-hidden>·</span>
                  <span>{t("libraryV2.episodes", { count: preview.episodeCount })}</span>
                </>
              ) : null}
              {preview.runtimeMinutes ? (
                <>
                  <span aria-hidden>·</span>
                  <span>
                    {t("libraryV2.detail.minutesValue", { minutes: preview.runtimeMinutes })}
                  </span>
                </>
              ) : null}
            </div>
            {hasExternalRatings && preview.ratings ? (
              <RatingsBadge ratings={preview.ratings} variant="detail" />
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-8 px-6 py-8 lg:grid-cols-[minmax(0,1fr)_330px] lg:px-10">
        <div className="flex min-w-0 flex-col gap-8">
          <div className="flex flex-wrap items-center gap-2">
            <AddToLibraryButton {...preview.addPayload} refreshOnAdd />
            {preview.trailer ? (
              <TrailerButton youtubeKey={preview.trailer.youtubeKey} title={preview.title} />
            ) : null}
          </div>

          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold tracking-tight">
              {t("libraryV2.detail.synopsis")}
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {preview.synopsis ?? t("libraryV2.detail.noSynopsis")}
            </p>
          </section>

          <Suspense fallback={<TitleCreditsSkeleton />}>
            <TitleCreditsSection
              source={preview.source}
              kind={preview.kind}
              sourceId={preview.sourceId}
            />
          </Suspense>

          {preview.seasons.length > 0 ? (
            <section className="flex flex-col gap-3">
              <SeasonsCollapsible
                total={preview.seasons.length}
                defaultOpen={preview.seasons.length <= 5}
              >
                <ul className="flex flex-col gap-2">
                  {preview.seasons.map((season) => {
                    const seasonPoster = normalizePosterSrc(tmdbImage(season.poster_path, "w154"));
                    return (
                      <li
                        key={season.id}
                        className="flex items-start gap-3 rounded-xl border bg-background p-3 shadow-sm"
                      >
                        <div className="relative aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-md bg-muted">
                          {seasonPoster ? (
                            <Image
                              src={seasonPoster}
                              alt=""
                              fill
                              sizes="48px"
                              unoptimized={!isNextImageOptimizable(seasonPoster)}
                              className="object-cover"
                            />
                          ) : null}
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-sm font-medium">{season.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {t("library.seasons.episodeCount", {
                              count: season.episode_count ?? 0,
                            })}
                            {season.air_date ? ` · ${season.air_date.slice(0, 4)}` : ""}
                          </span>
                          {season.overview?.trim() ? (
                            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                              {season.overview.trim()}
                            </p>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </SeasonsCollapsible>
            </section>
          ) : null}

          <Suspense fallback={null}>
            <WatchOrderSection
              source={preview.source}
              kind={preview.kind}
              sourceId={preview.sourceId}
            />
          </Suspense>
        </div>

        <aside className="flex flex-col gap-5">
          <div className="rounded-2xl border bg-card p-5">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <InfoIcon className="size-5" aria-hidden />
              </span>
              <h3 className="text-sm font-semibold tracking-tight">
                {t("libraryV2.detail.details")}
              </h3>
            </div>
            <dl className="flex flex-col gap-3">
              {detailRows.map(([k, v]) => (
                <DetailRow key={k} label={k} value={v} />
              ))}
            </dl>
          </div>

          {preview.providers ? (
            <div className="rounded-2xl border bg-card p-5">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <MonitorPlayIcon className="size-5" aria-hidden />
                </span>
                <h3 className="text-sm font-semibold tracking-tight">
                  {t("libraryV2.detail.availableOn")}
                </h3>
              </div>
              {preview.providers.type === "tmdb" ? (
                <ProvidersRow data={preview.providers.data} max={8} withLabel={false} />
              ) : (
                <AnimeProvidersRow items={preview.providers.items} withLabel={false} />
              )}
            </div>
          ) : null}
        </aside>
      </div>

      <div className="mx-auto w-full max-w-7xl px-6 pb-12 lg:px-10">
        <TitleComments source={preview.source} sourceId={preview.sourceId} kind={preview.kind} />
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
