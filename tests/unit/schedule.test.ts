import { describe, expect, it } from "vitest";
import {
  addDaysToIsoDate,
  bogotaDateKey,
  bucketScheduleItems,
  formatFuzzyStartDate,
} from "@/features/schedule/transform";
import type { ScheduleItem } from "@/features/schedule/types";

describe("schedule date helpers", () => {
  it("converts UTC instants to America/Bogota calendar date keys", () => {
    // 2026-12-08T03:00:00Z is 2026-12-07 22:00 in America/Bogota (UTC-5)
    expect(bogotaDateKey(new Date("2026-12-08T03:00:00Z"))).toBe("2026-12-07");
    expect(bogotaDateKey(new Date("2026-12-08T06:00:00Z"))).toBe("2026-12-08");
  });

  it("shifts ISO calendar dates across month and year boundaries", () => {
    expect(addDaysToIsoDate("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("formats fuzzy AniList start dates when year, month, and day exist", () => {
    expect(formatFuzzyStartDate({ year: 2027, month: 4, day: 5 })).toBe("2027-04-05");
    expect(formatFuzzyStartDate({ year: 2027, month: 4, day: null })).toBeNull();
  });
});

describe("bucketScheduleItems", () => {
  const makeItem = (
    key: string,
    dateKey: string,
    title: string,
    airDateIso?: string,
  ): ScheduleItem => ({
    key,
    source: "tmdb",
    kind: "tv",
    sourceId: key,
    title,
    posterUrl: null,
    dateKey,
    airDateIso: airDateIso ?? `${dateKey}T12:00:00-05:00`,
    hasExactTime: Boolean(airDateIso),
    seasonNumber: 1,
    episodeNumber: 2,
    episodeName: null,
    inLibraryStatus: "watching",
    href: `/library/${key}`,
  });

  it("groups items into rolling 7 days, drops past items, and separates releases beyond day 6", () => {
    const out = bucketScheduleItems(
      [
        makeItem("past", "2026-12-06", "Yesterday Show"),
        makeItem("today-late", "2026-12-07", "Late Show", "2026-12-07T22:00:00-05:00"),
        makeItem("today-early", "2026-12-07", "Early Show", "2026-12-07T09:00:00-05:00"),
        makeItem("day6", "2026-12-13", "Day Six Finale"),
        makeItem("later", "2026-12-20", "Next Month Premiere"),
      ],
      "2026-12-07",
    );

    expect(out.weekDays).toHaveLength(7);
    expect(out.weekDays[0]?.items.map((i) => i.key)).toEqual(["today-early", "today-late"]);
    expect(out.weekDays[6]?.items.map((i) => i.key)).toEqual(["day6"]);
    expect(out.upcomingLater.map((i) => i.key)).toEqual(["later"]);
  });
});
