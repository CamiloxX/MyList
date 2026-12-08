/**
 * Pure helpers to store and compute per-season TV episode progress inside
 * `media_items.raw_metadata.season_progress` alongside whole-season completion
 * entries in `watch_entries.season_number`.
 */

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Extracts a sanitized `seasonNumber -> watchedEpisodeCount` map from
 * `media_items.raw_metadata.season_progress`.
 */
export function readSeasonProgressMap(rawMetadata: unknown): Record<string, number> {
  if (!isPlainRecord(rawMetadata)) return {};
  const rawProgress = rawMetadata.season_progress;
  if (!isPlainRecord(rawProgress)) return {};

  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(rawProgress)) {
    if (!/^\d+$/.test(key)) continue;
    const seasonNum = Number.parseInt(key, 10);
    if (seasonNum <= 0) continue;
    if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
      out[String(seasonNum)] = value;
    }
  }
  return out;
}

/**
 * Returns a shallow copy of `rawMetadata` with updated `season_progress`,
 * omitting empty/zero entries (and dropping `season_progress` when empty).
 */
export function writeSeasonProgressToMetadata(
  rawMetadata: unknown,
  seasonProgress: Record<string, number>,
): Record<string, unknown> {
  const base: Record<string, unknown> = isPlainRecord(rawMetadata) ? { ...rawMetadata } : {};
  const filtered: Record<string, number> = {};

  for (const [key, count] of Object.entries(seasonProgress)) {
    if (!/^\d+$/.test(key)) continue;
    const seasonNum = Number.parseInt(key, 10);
    if (seasonNum > 0 && Number.isInteger(count) && count > 0) {
      filtered[String(seasonNum)] = count;
    }
  }

  if (Object.keys(filtered).length > 0) {
    base.season_progress = filtered;
  } else {
    delete base.season_progress;
  }
  return base;
}

/**
 * Computes effective episodes watched in a single TV season, treating a
 * `watch_entries.season_number` completion record as full season completion.
 */
export function computeEffectiveSeasonWatched(input: {
  seasonNumber: number;
  seasonEpisodeCount: number;
  watchedSeasonNumbers: ReadonlySet<number>;
  seasonProgress: Record<string, number>;
}): number {
  const cap = Math.max(0, input.seasonEpisodeCount);
  if (input.watchedSeasonNumbers.has(input.seasonNumber)) {
    return cap;
  }
  const raw = input.seasonProgress[String(input.seasonNumber)] ?? 0;
  if (raw <= 0 || cap === 0) return 0;
  return Math.min(raw, cap);
}

/**
 * Aggregates episode counts and total watched episodes across all numbered TV
 * seasons (`season_number > 0`), reporting whether every populated season is complete.
 */
export function computeTvTotalProgress(input: {
  seasons: ReadonlyArray<{ season_number: number; episode_count?: number | null }>;
  watchedSeasonNumbers: ReadonlySet<number>;
  seasonProgress: Record<string, number>;
}): { totalEpisodes: number; watchedEpisodes: number; allSeasonsComplete: boolean } {
  let totalEpisodes = 0;
  let watchedEpisodes = 0;
  let populatedSeasons = 0;
  let completedSeasons = 0;

  for (const season of input.seasons) {
    if (season.season_number <= 0) continue;
    const seasonCount = Math.max(0, season.episode_count ?? 0);
    const watched = computeEffectiveSeasonWatched({
      seasonNumber: season.season_number,
      seasonEpisodeCount: seasonCount,
      watchedSeasonNumbers: input.watchedSeasonNumbers,
      seasonProgress: input.seasonProgress,
    });
    totalEpisodes += seasonCount;
    watchedEpisodes += watched;

    if (seasonCount > 0) {
      populatedSeasons += 1;
      if (watched >= seasonCount) {
        completedSeasons += 1;
      }
    }
  }

  const clampedWatched = totalEpisodes > 0 ? Math.min(watchedEpisodes, totalEpisodes) : 0;
  const allSeasonsComplete =
    totalEpisodes > 0 &&
    clampedWatched >= totalEpisodes &&
    populatedSeasons > 0 &&
    completedSeasons === populatedSeasons;

  return { totalEpisodes, watchedEpisodes: clampedWatched, allSeasonsComplete };
}
