export type ScheduleItem = {
  key: string;
  source: "tmdb" | "anilist";
  kind: "movie" | "tv" | "anime";
  sourceId: string;
  title: string;
  posterUrl: string | null;
  /** Date bucket key (`YYYY-MM-DD`) normalized to `America/Bogota` time. */
  dateKey: string;
  airDateIso: string;
  hasExactTime: boolean;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeName: string | null;
  inLibraryStatus: "watching" | "pending" | null;
  href: string;
};

export type ScheduleDayBucket = {
  dateKey: string;
  dayOffset: number;
  items: ScheduleItem[];
};

export type WeeklyScheduleData = {
  todayKey: string;
  myWeekDays: ScheduleDayBucket[];
  myUpcomingLater: ScheduleItem[];
  discoverWeekDays: ScheduleDayBucket[];
  totalMyThisWeek: number;
  totalDiscoverThisWeek: number;
};
