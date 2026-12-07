export type CreditSource = "tmdb" | "anilist";

export type CreditEntityKind = "person" | "company" | "network" | "studio";

export type LibraryStatus = "watching" | "watched" | "pending" | "dropped";

export type CreditChip = {
  id: string;
  name: string;
  roleLabel?: string | null;
  entityKind: CreditEntityKind;
  href: string;
};

export type CastMember = {
  key: string;
  id: string;
  name: string;
  character: string | null;
  imageUrl: string | null;
  href: string | null;
};

export type TitleCredits = {
  source: CreditSource;
  creators: CreditChip[];
  studios: CreditChip[];
  cast: CastMember[];
};

export type LibraryMatch = {
  id: string;
  status: LibraryStatus;
};

export type FilmographyWork = {
  key: string;
  source: CreditSource;
  kind: "movie" | "tv" | "anime";
  sourceId: string;
  altAnilistId?: string | null;
  title: string;
  year: number | null;
  posterUrl: string | null;
  role: string | null;
  score: string | null;
  popularityWeight: number;
  libraryItem: LibraryMatch | null;
  href: string;
};

export type CreditEntityDetail = {
  source: CreditSource;
  entityKind: CreditEntityKind;
  entityId: string;
  name: string;
  nativeName: string | null;
  subtitle: string | null;
  description: string | null;
  imageUrl: string | null;
  isLogoImage: boolean;
  works: FilmographyWork[];
  watchedCount: number;
  inLibraryCount: number;
};
