import { ArrowUpRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { OmdbRatings } from "@/lib/omdb/schemas";
import {
  FilmaffinityTile,
  ImdbWordmark,
  MetacriticTile,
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
 *   - IMDb (yellow wordmark + score / 10)
 *   - Rotten Tomatoes (tomato % critics + optional popcorn % audience)
 *   - FilmAffinity (royal-blue star + FA badge + score / 10)
 *   - Metacritic (semaphore tile + score / 100)
 *
 * Uses compact inline tokens on search/discover cards and elevated clickable
 * pills on detail pages. Missing sources are omitted silently.
 */
export function RatingsBadge({ ratings, variant = "compact" }: Props) {
  const t = useTranslations("externalRatings");

  const imdb = Number.parseFloat(ratings.imdb ?? "");
  const rt = Number.parseFloat(ratings.rottenTomatoes ?? "");
  const rtAud = Number.parseFloat(ratings.rottenTomatoesAudience ?? "");
  const fa = Number.parseFloat(ratings.filmaffinity ?? "");
  const meta = Number.parseFloat(ratings.metacritic ?? "");

  const hasImdb = Number.isFinite(imdb);
  const hasRt = Number.isFinite(rt);
  const hasRtAud = Number.isFinite(rtAud);
  const hasFa = Number.isFinite(fa);
  const hasMeta = Number.isFinite(meta);

  const isDetail = variant === "detail";
  const hasFaLink = isDetail && Boolean(ratings.filmaffinityUrl);

  if (!hasImdb && !hasRt && !hasRtAud && !hasFa && !hasFaLink && !hasMeta) return null;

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

      {hasFa ? (
        <RatingPill
          href={ratings.filmaffinityUrl}
          title={t("filmaffinityTooltip", { score: fa.toFixed(1) })}
          detail={isDetail}
        >
          <FilmaffinityTile className={isDetail ? "h-[18px] w-auto" : "h-3.5 w-auto"} />
          <span>{fa.toFixed(1)}</span>
          {isDetail ? <span className="text-xs font-normal text-muted-foreground">/10</span> : null}
        </RatingPill>
      ) : hasFaLink ? (
        <RatingPill href={ratings.filmaffinityUrl} title={t("filmaffinityLinkTooltip")} detail>
          <FilmaffinityTile className="h-[18px] w-auto" />
          <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden />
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
