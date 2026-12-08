import { getAnilistEpisodes } from "@/lib/anilist/episodes";
import { AnimeEpisodesClient } from "./anime-episodes-client";

type AnimeEpisodesSectionProps = {
  mediaItemId?: string;
  sourceId: string;
  initialWatched?: number;
  storedTotal?: number | null;
  readOnly?: boolean;
};

/**
 * Server Component loading AniList episode guide metadata and rendering the
 * unified anime progress tracker + collapsible episode list.
 */
export async function AnimeEpisodesSection({
  mediaItemId,
  sourceId,
  initialWatched = 0,
  storedTotal = null,
  readOnly = false,
}: AnimeEpisodesSectionProps) {
  const fetched = await getAnilistEpisodes(sourceId);
  if (readOnly && fetched.episodes.length === 0) return null;

  const total =
    (storedTotal != null && storedTotal > 0 ? storedTotal : null) ??
    fetched.totalEpisodes ??
    (fetched.episodes.length > 0 ? fetched.episodes.length : null);

  return (
    <AnimeEpisodesClient
      mediaItemId={mediaItemId}
      total={total}
      initialWatched={initialWatched}
      episodes={fetched.episodes}
      readOnly={readOnly}
    />
  );
}
