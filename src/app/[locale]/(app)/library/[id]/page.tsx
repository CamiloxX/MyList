import { ArrowLeftIcon, PlayIcon } from "lucide-react";
import { headers } from "next/headers";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getTitleBadges } from "@/features/badges/queries";
import { TitleCreditsSection, TitleCreditsSkeleton } from "@/features/credits";
import { AnimeProvidersRow } from "@/features/discover/components/anime-providers-row";
import { ProvidersRow } from "@/features/discover/components/providers-row";
import { RatingsBadge } from "@/features/discover/components/ratings-badge";
import { resolveMediaWatchUrl } from "@/features/library/actions";
import { AnimeEpisodesSection } from "@/features/library/components/anime-episodes-section";
import { NextEpisodeCard } from "@/features/library/components/next-episode-card";
import { NotifyEpisodesToggle } from "@/features/library/components/notify-episodes-toggle";
import { RemoveButton } from "@/features/library/components/remove-button";
import { SeasonsList } from "@/features/library/components/seasons-list";
import { StatusSelect } from "@/features/library/components/status-select";
import { TrailerButton } from "@/features/library/components/trailer-button";
import { WatchEntryList, type WatchEntryRow } from "@/features/library/components/watch-entry-list";
import { WatchEntryTrigger } from "@/features/library/components/watch-entry-trigger";
import type { MediaStatus } from "@/features/library/status";
import { DesktopSeriesDetail } from "@/features/library-v2/components/desktop-series-detail";
import { TitleBadgesCard } from "@/features/library-v2/components/title-badges-card";
import { WatchOrderSection } from "@/features/library-v2/components/watch-order-section";
import { type AnimeStreamingItem, resolveAnimeStreaming } from "@/features/library-v2/detail-data";
import { fetchTitleRatings } from "@/features/library-v2/ratings";
import { AddToListButton } from "@/features/lists/components/add-to-list-button";
import { getListsForItem } from "@/features/lists/queries";
import { SimilarTitlesSection, SimilarTitlesSkeleton } from "@/features/similar";
import { TitleComments } from "@/features/title-comments/components/title-comments";
import { Link } from "@/i18n/navigation";
import type { AiringStatus } from "@/lib/airing-status";
import { getAnilistNextEpisode } from "@/lib/anilist/next-episode";
import { isValidIsoCalendarDate } from "@/lib/dates";
import { isMobileUserAgent } from "@/lib/device";
import { getJikanAiringStatus } from "@/lib/jikan/airing";
import { getJikanTrailer } from "@/lib/jikan/videos";
import { loadingDemoDelay } from "@/lib/loading-demo";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import type { WatchProvidersForTitle } from "@/lib/tmdb/discover";
import { getTmdbTvAiringStatus, getTmdbTvNextEpisode } from "@/lib/tmdb/tv";
import { getTmdbTrailer } from "@/lib/tmdb/videos";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

type DetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ log?: string }>;
};

export default async function MediaDetailPage({ params, searchParams }: DetailPageProps) {
  const { id } = await params;
  const { log } = (await searchParams) ?? {};
  const defaultOpenLog = log === "true";

  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  // Desktop devices get the new v2 detail; mobile keeps the layout below.
  if (!isMobileUserAgent((await headers()).get("user-agent"))) {
    return <DesktopSeriesDetail id={id} defaultOpenLog={defaultOpenLog} />;
  }

  await loadingDemoDelay();
  const supabase = await createClient();

  const { data: item } = await supabase.from("media_items").select("*").eq("id", id).maybeSingle();

  if (!item) {
    notFound();
  }

  const [
    entriesList,
    trailer,
    providers,
    airing,
    nextEpisode,
    listMemberships,
    titleBadges,
    ratings,
    t,
    format,
  ] = await Promise.all([
    fetchAllRows<WatchEntryRow>(
      (from, to) =>
        supabase
          .from("watch_entries")
          .select("id, watched_on, rating, platform, notes, season_number")
          .eq("media_item_id", id)
          .order("watched_on", { ascending: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, to) as unknown as PromiseLike<{
          data: WatchEntryRow[] | null;
          error: { message: string } | null;
        }>,
    ).catch(() => [] as WatchEntryRow[]),
    fetchTrailerFor(item.source, item.kind, item.source_id),
    fetchWatchProviders(item.source, item.kind, item.source_id),
    fetchAiringStatus(item.source, item.kind, item.source_id),
    fetchNextEpisode(item.source, item.kind, item.source_id),
    getListsForItem(item.id),
    getTitleBadges(item),
    fetchTitleRatings(item.source, item.kind, item.source_id),
    getTranslations(),
    getFormatter(),
  ]);

  const watchUrl = await resolveMediaWatchUrl(item, providers).catch(() => null);

  // Build the "next episode" card data: an episode code (T2E5 / Ep 5) plus an
  // absolute date (and time for anime) formatted in Colombia time. The live
  // countdown itself is computed client-side in <NextEpisodeCard>.
  let nextEpisodeCode: string | null = null;
  let nextEpisodeDate: string | null = null;
  let nextEpisodeTime: string | null = null;
  if (nextEpisode?.airDateIso) {
    if (nextEpisode.seasonNumber != null && nextEpisode.episodeNumber != null) {
      nextEpisodeCode = t("library.detail.nextEpisode.tvCode", {
        season: nextEpisode.seasonNumber,
        episode: nextEpisode.episodeNumber,
      });
    } else if (nextEpisode.episodeNumber != null) {
      nextEpisodeCode = t("library.detail.nextEpisode.animeCode", {
        episode: nextEpisode.episodeNumber,
      });
    }
    const airDate = new Date(nextEpisode.airDateIso);
    if (!Number.isNaN(airDate.getTime())) {
      nextEpisodeDate = format.dateTime(airDate, {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "America/Bogota",
      });
      if (nextEpisode.hasExactTime) {
        nextEpisodeTime = format.dateTime(airDate, {
          hour: "numeric",
          minute: "2-digit",
          timeZone: "America/Bogota",
        });
      }
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/library"
        aria-label={t("library.detail.back")}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "self-start text-muted-foreground",
        )}
      >
        <ArrowLeftIcon className="size-4" aria-hidden />
      </Link>

      <article className="relative isolate overflow-hidden rounded-2xl ring-1 ring-foreground/10">
        {/* Backdrop: the same poster blown up + heavily blurred behind the
            content, with a gradient scrim so text stays readable on light AND
            dark themes. Hidden from assistive tech — purely decorative. */}
        {item.poster_url ? (
          <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
            <Image
              src={item.poster_url}
              alt=""
              fill
              sizes="100vw"
              className="scale-125 object-cover blur-2xl"
              priority
            />
            <div className="absolute inset-0 bg-gradient-to-r from-background/85 via-background/70 to-background/85" />
            <div className="absolute inset-0 bg-gradient-to-b from-background/40 via-transparent to-background/60" />
          </div>
        ) : (
          <div className="absolute inset-0 -z-10 bg-card" aria-hidden />
        )}

        <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-6">
          <div className="relative aspect-[2/3] w-32 shrink-0 overflow-hidden rounded-md bg-muted shadow-lg ring-1 ring-foreground/10 sm:w-40">
            {item.poster_url ? (
              <Image
                src={item.poster_url}
                alt={t("posters.alt", { title: item.title })}
                fill
                sizes="(min-width: 640px) 160px, 128px"
                className="object-cover"
                style={{ viewTransitionName: `poster-${item.id}` }}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
                {t("common.noPoster")}
              </div>
            )}
            {nextEpisode?.airDateIso && nextEpisodeDate ? (
              <NextEpisodeCard
                airDateIso={nextEpisode.airDateIso}
                episodeCode={nextEpisodeCode}
                dateLabel={nextEpisodeDate}
                timeLabel={nextEpisodeTime}
              />
            ) : null}
          </div>
          <div className="flex flex-col gap-3">
            <header className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight drop-shadow-sm">
                  {item.title}
                </h1>
                <Badge variant="secondary">{t(`kinds.${item.kind}`)}</Badge>
                {airing !== "unknown" && (item.kind === "tv" || item.kind === "anime") ? (
                  <Badge
                    variant="secondary"
                    className={cn(
                      "border-transparent",
                      airing === "airing" &&
                        "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                      airing === "upcoming" && "bg-sky-500/15 text-sky-700 dark:text-sky-300",
                      airing === "ended" && "bg-muted text-muted-foreground",
                    )}
                  >
                    {t(`library.detail.airing.${airing}`)}
                  </Badge>
                ) : null}
                {item.year ? (
                  <span className="text-sm text-muted-foreground">{item.year}</span>
                ) : null}
              </div>
              {item.original_title && item.original_title !== item.title ? (
                <p className="text-sm text-muted-foreground">{item.original_title}</p>
              ) : null}
              {ratings ? <RatingsBadge ratings={ratings} variant="detail" /> : null}
            </header>
            <div className="flex flex-wrap items-center gap-2">
              <StatusSelect id={item.id} current={item.status as MediaStatus} />
              {watchUrl ? (
                <a
                  href={watchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(
                    buttonVariants({ variant: "default", size: "sm" }),
                    "gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-sm transition-colors",
                  )}
                >
                  <PlayIcon className="size-4 shrink-0 fill-current" aria-hidden />
                  <span>{t("library.detail.watchNow")}</span>
                </a>
              ) : null}
              {trailer ? (
                <TrailerButton youtubeKey={trailer.youtubeKey} title={item.title} />
              ) : null}
              {item.kind === "tv" || item.kind === "anime" ? (
                <NotifyEpisodesToggle id={item.id} initial={item.notify_episodes} />
              ) : null}
              <AddToListButton mediaItemId={item.id} lists={listMemberships} />
              <RemoveButton id={item.id} title={item.title} />
            </div>
            {providers ? (
              providers.type === "tmdb" ? (
                <ProvidersRow data={providers.data} max={6} />
              ) : (
                <AnimeProvidersRow items={providers.items} />
              )
            ) : null}
            <p className="text-xs text-muted-foreground">
              {t("library.detail.entriesCount", { count: entriesList.length })}
            </p>
          </div>
        </div>
      </article>

      <TitleBadgesCard badges={titleBadges} />

      <Suspense fallback={<TitleCreditsSkeleton />}>
        <TitleCreditsSection source={item.source} kind={item.kind} sourceId={item.source_id} />
      </Suspense>

      {item.kind === "tv" && item.source === "tmdb" ? (
        <SeasonsList
          mediaItemId={item.id}
          tmdbId={item.source_id}
          rawMetadata={item.raw_metadata}
        />
      ) : null}

      {item.kind === "anime" ? (
        <Suspense fallback={null}>
          <AnimeEpisodesSection
            mediaItemId={item.id}
            sourceId={item.source_id}
            initialWatched={item.episodes_watched ?? 0}
            storedTotal={item.episode_count}
          />
        </Suspense>
      ) : null}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
        <h2 className="text-lg font-medium">{t("library.detail.history")}</h2>
        <div className="order-3 sm:order-2">
          <WatchEntryTrigger
            mediaItemId={item.id}
            mediaTitle={item.title}
            defaultOpen={defaultOpenLog}
          />
        </div>
        <div className="order-2 sm:order-3 sm:col-span-2">
          <WatchEntryList entries={entriesList} mediaItemId={item.id} />
        </div>
      </section>

      <Suspense fallback={null}>
        <WatchOrderSection source={item.source} kind={item.kind} sourceId={item.source_id} />
      </Suspense>

      <Suspense fallback={<SimilarTitlesSkeleton />}>
        <SimilarTitlesSection source={item.source} kind={item.kind} sourceId={item.source_id} />
      </Suspense>

      <TitleComments source={item.source} sourceId={item.source_id} kind={item.kind} />
    </div>
  );
}

/**
 * Routes the trailer lookup to the right provider based on where the title
 * came from. Anime entries fan out to Jikan/MyAnimeList; movies and TV go
 * through TMDB. Anything else (or any failure) returns null and the watch
 * trailer button just doesn't render.
 */
async function fetchTrailerFor(
  source: string,
  kind: string,
  sourceId: string,
): Promise<{ youtubeKey: string } | null> {
  if (source === "tmdb" && (kind === "movie" || kind === "tv")) {
    return getTmdbTrailer(kind, sourceId);
  }
  if (source === "anilist" && kind === "anime") {
    return getJikanTrailer(sourceId);
  }
  return null;
}

type DetailProviders =
  | { type: "tmdb"; data: WatchProvidersForTitle }
  | { type: "anime"; items: AnimeStreamingItem[] }
  | null;

/**
 * Resolves where a title can be watched, for the "available on" row. TMDB
 * movies/TV return provider logos (rendered via ProvidersRow); anime resolves
 * to AniList/Jikan streaming links (logos when AniList has them, else linked
 * chips). Region is fixed to Colombia, matching the watch URL.
 */
async function fetchWatchProviders(
  source: string,
  kind: string,
  sourceId: string,
): Promise<DetailProviders> {
  if (source === "tmdb" && (kind === "movie" || kind === "tv")) {
    const numericId = Number.parseInt(sourceId, 10);
    if (!Number.isFinite(numericId) || numericId <= 0) return null;
    const { getWatchProvidersForTitle } = await import("@/lib/tmdb/discover");
    const data = await getWatchProvidersForTitle(numericId, kind, "CO").catch(() => null);
    return data ? { type: "tmdb", data } : null;
  }
  if (source === "anilist" && kind === "anime") {
    const items = await resolveAnimeStreaming(sourceId);
    if (items.length > 0) return { type: "anime", items };
  }
  return null;
}

/**
 * Resolves the airing state (en emisión / finalizada / próximamente) for the
 * detail-page badge. Only series and anime have one; everything else is unknown.
 */
async function fetchAiringStatus(
  source: string,
  kind: string,
  sourceId: string,
): Promise<AiringStatus> {
  if (source === "tmdb" && kind === "tv") return getTmdbTvAiringStatus(sourceId);
  if (source === "anilist" && kind === "anime") return getJikanAiringStatus(sourceId);
  return "unknown";
}

type NextEpisodeInfo = {
  seasonNumber: number | null;
  episodeNumber: number | null;
  /** ISO instant to format. TMDB date is anchored at noon UTC to avoid the
   *  date-only value rolling to the previous day in Colombia (UTC-5). */
  airDateIso: string | null;
  /** AniList gives an exact airing instant (show the time); TMDB only a date. */
  hasExactTime: boolean;
};

/**
 * Next scheduled episode for series (TMDB, exact date) and anime (AniList,
 * exact timestamp via the stored MAL id). Null for movies / finished shows.
 */
async function fetchNextEpisode(
  source: string,
  kind: string,
  sourceId: string,
): Promise<NextEpisodeInfo | null> {
  if (source === "tmdb" && kind === "tv") {
    const ep = await getTmdbTvNextEpisode(sourceId);
    if (!ep?.airDate || !isValidIsoCalendarDate(ep.airDate)) return null;
    return {
      seasonNumber: ep.seasonNumber,
      episodeNumber: ep.episodeNumber,
      airDateIso: `${ep.airDate}T12:00:00Z`,
      hasExactTime: false,
    };
  }
  if (source === "anilist" && kind === "anime") {
    const ep = await getAnilistNextEpisode(sourceId);
    if (!ep || !Number.isFinite(ep.airingAt)) return null;
    const date = new Date(ep.airingAt * 1000);
    if (Number.isNaN(date.getTime())) return null;
    return {
      seasonNumber: null,
      episodeNumber: ep.episode,
      airDateIso: date.toISOString(),
      hasExactTime: true,
    };
  }
  return null;
}
