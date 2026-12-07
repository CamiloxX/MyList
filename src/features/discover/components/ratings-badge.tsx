import { useTranslations } from "next-intl";
import type { OmdbRatings } from "@/lib/omdb/schemas";
import {
  AniListBadge,
  ImdbWordmark,
  KitsuIcon,
  MetacriticTile,
  MyAnimeListBadge,
  PopcornIcon,
  TomatoIcon,
} from "./score-icons";

type Props = {
  ratings: OmdbRatings;
  variant?: "compact" | "detail";
};

function RatingPill({
  href,
  title,
  detail,
  children,
}: {
  href?: string | null;
  title: string;
  detail: boolean;
  children: React.ReactNode;
}) {
  if (!detail) {
    return (
      <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums" title={title}>
        {children}
      </span>
    );
  }

  const className =
    "inline-flex items-center gap-2 rounded-xl border border-border/75 bg-background/70 px-3 py-1.5 text-sm font-semibold tabular-nums shadow-xs backdrop-blur-sm transition-colors hover:border-primary/45 hover:bg-accent/70";

  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" title={title} className={className}>
        {children}
      </a>
    );
  }

  return (
    <span title={title} className={className}>
      {children}
    </span>
  );
}

/**
 * Multi-source row of review scores ordered by recognizer familiarity:
 *   - Anime platforms (when present): MyAnimeList (/ 10), AniList (%), Kitsu (%)
 *   - IMDb (official gold 2016 wordmark + score / 10)
 *   - Rotten Tomatoes (Tomatometer % + optional Popcornmeter % audience)
 *   - Metacritic (official black/gold roundel + Metascore / 100)
 *
 * Uses compact inline tokens on search/discover cards and elevated clickable
 * pills on detail pages. Missing sources are omitted silently.
 */
export function RatingsBadge({ ratings, variant = "compact" }: Props) {
  const t = useTranslations("externalRatings");

  const mal = Number.parseFloat(ratings.myAnimeList ?? "");
  const al = Number.parseFloat(ratings.anilist ?? "");
  const kitsu = Number.parseFloat(ratings.kitsu ?? "");
  const imdb = Number.parseFloat(ratings.imdb ?? "");
  const rt = Number.parseFloat(ratings.rottenTomatoes ?? "");
  const rtAud = Number.parseFloat(ratings.rottenTomatoesAudience ?? "");
  const meta = Number.parseFloat(ratings.metacritic ?? "");

  const hasMal = Number.isFinite(mal);
  const hasAl = Number.isFinite(al);
  const hasKitsu = Number.isFinite(kitsu);
  const hasImdb = Number.isFinite(imdb);
  const hasRt = Number.isFinite(rt);
  const hasRtAud = Number.isFinite(rtAud);
  const hasMeta = Number.isFinite(meta);

  if (!hasMal && !hasAl && !hasKitsu && !hasImdb && !hasRt && !hasRtAud && !hasMeta) return null;

  const isDetail = variant === "detail";
  const rtTitle =
    hasRt && hasRtAud
      ? t("rtBothTooltip", { critics: Math.round(rt), audience: Math.round(rtAud) })
      : hasRt
        ? t("rtCriticsOnlyTooltip", { critics: Math.round(rt) })
        : t("rtAudienceOnlyTooltip", { audience: Math.round(rtAud) });

  return (
    <div
      className={
        isDetail
          ? "flex flex-wrap items-center gap-2"
          : "flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm"
      }
    >
      {hasMal ? (
        <RatingPill
          href={ratings.myAnimeListUrl}
          title={t("malTooltip", { score: mal.toFixed(2) })}
          detail={isDetail}
        >
          <MyAnimeListBadge className={isDetail ? "h-[18px] w-auto" : "h-3.5 w-auto"} />
          <span>{mal.toFixed(2)}</span>
          {isDetail ? <span className="text-xs font-normal text-muted-foreground">/10</span> : null}
        </RatingPill>
      ) : null}

      {hasAl ? (
        <RatingPill
          href={ratings.anilistUrl}
          title={t("anilistTooltip", { score: Math.round(al) })}
          detail={isDetail}
        >
          <AniListBadge className={isDetail ? "size-[18px]" : "size-4"} />
          <span>{Math.round(al)}%</span>
        </RatingPill>
      ) : null}

      {hasKitsu ? (
        <RatingPill
          href={ratings.kitsuUrl}
          title={t("kitsuTooltip", { score: Math.round(kitsu) })}
          detail={isDetail}
        >
          <KitsuIcon className={isDetail ? "size-[18px]" : "size-4"} />
          <span>{Math.round(kitsu)}%</span>
        </RatingPill>
      ) : null}

      {hasImdb ? (
        <RatingPill
          href={ratings.imdbUrl}
          title={t("imdbTooltip", { score: imdb.toFixed(1) })}
          detail={isDetail}
        >
          <ImdbWordmark className={isDetail ? "h-[18px] w-auto" : "h-3.5 w-auto"} />
          <span>{imdb.toFixed(1)}</span>
          {isDetail ? <span className="text-xs font-normal text-muted-foreground">/10</span> : null}
        </RatingPill>
      ) : null}

      {hasRt || hasRtAud ? (
        <RatingPill href={ratings.rottenTomatoesUrl} title={rtTitle} detail={isDetail}>
          {hasRt ? (
            <>
              <TomatoIcon fresh={rt >= 60} className={isDetail ? "size-[18px]" : "size-4"} />
              <span>{Math.round(rt)}%</span>
            </>
          ) : null}
          {hasRt && hasRtAud ? (
            <span className="text-muted-foreground/50" aria-hidden>
              ·
            </span>
          ) : null}
          {hasRtAud ? (
            <>
              <PopcornIcon positive={rtAud >= 60} className={isDetail ? "size-[18px]" : "size-4"} />
              <span>{Math.round(rtAud)}%</span>
            </>
          ) : null}
        </RatingPill>
      ) : null}

      {hasMeta ? (
        <RatingPill
          href={ratings.metacriticUrl}
          title={t("metacriticTooltip", { score: Math.round(meta) })}
          detail={isDetail}
        >
          <MetacriticTile
            value={Math.round(meta)}
            className={isDetail ? "size-[18px]" : "size-4"}
          />
          <span>{Math.round(meta)}</span>
          {isDetail ? (
            <span className="text-xs font-normal text-muted-foreground">/100</span>
          ) : null}
        </RatingPill>
      ) : null}
    </div>
  );
}
