export type LibraryMatchStatus = "watching" | "watched" | "pending" | "dropped";

export type SimilarTitleItem = {
  key: string;
  source: "tmdb" | "anilist";
  kind: "movie" | "tv" | "anime";
  sourceId: string;
  altAnilistId?: string | null;
  title: string;
  posterUrl: string | null;
  year: number | null;
  score: string | null;
  libraryItem: {
    id: string;
    status: LibraryMatchStatus;
  } | null;
  href: string;
};
