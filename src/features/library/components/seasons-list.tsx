import { createClient } from "@/lib/supabase/server";
import { tmdbImage } from "@/lib/tmdb/images";
import { getTmdbTvSeasons } from "@/lib/tmdb/tv";
import { computeEffectiveSeasonWatched, readSeasonProgressMap } from "../episode-progress";
import { SeasonEpisodeAccordion } from "./season-episode-accordion";
import { SeasonsCollapsible } from "./seasons-collapsible";

/**
 * Server component listing every season of a TMDB TV show. Each season row is
 * expandable via `<SeasonEpisodeAccordion />` to inspect episodes lazily and
 * mark progress up to any chapter.
 *
 * Hidden entirely (returns null) when TMDB has no seasons or the fetch fails.
 */
export async function SeasonsList({
  mediaItemId,
  tmdbId,
  rawMetadata,
}: {
  mediaItemId: string;
  tmdbId: string;
  rawMetadata?: unknown;
}) {
  const supabase = await createClient();
  const [seasons, { data: watchedRows }, metaRow] = await Promise.all([
    getTmdbTvSeasons(tmdbId),
    supabase
      .from("watch_entries")
      .select("season_number")
      .eq("media_item_id", mediaItemId)
      .not("season_number", "is", null),
    rawMetadata === undefined
      ? supabase.from("media_items").select("raw_metadata").eq("id", mediaItemId).maybeSingle()
      : Promise.resolve(null),
  ]);

  if (!seasons || seasons.length === 0) return null;

  const watchedSet = new Set<number>(
    (watchedRows ?? []).map((r) => r.season_number).filter((n): n is number => n !== null),
  );
  const resolvedMeta = rawMetadata === undefined ? metaRow?.data?.raw_metadata : rawMetadata;
  const seasonProgress = readSeasonProgressMap(resolvedMeta);

  return (
    <SeasonsCollapsible total={seasons.length} defaultOpen={seasons.length <= 6}>
      <ul className="flex flex-col gap-2">
        {seasons.map((season) => {
          const epCount = season.episode_count ?? 0;
          const initialWatched = computeEffectiveSeasonWatched({
            seasonNumber: season.season_number,
            seasonEpisodeCount: epCount,
            watchedSeasonNumbers: watchedSet,
            seasonProgress,
          });
          return (
            <SeasonEpisodeAccordion
              key={season.id}
              mediaItemId={mediaItemId}
              tvId={tmdbId}
              seasonNumber={season.season_number}
              name={season.name}
              posterUrl={tmdbImage(season.poster_path, "w154")}
              airYear={season.air_date ? season.air_date.slice(0, 4) : null}
              episodeCount={epCount}
              initialWatchedCount={initialWatched}
            />
          );
        })}
      </ul>
    </SeasonsCollapsible>
  );
}
