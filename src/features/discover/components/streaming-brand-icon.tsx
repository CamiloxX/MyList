import { resolveProviderTileColor } from "@/lib/anilist/streaming-utils";
import { cn } from "@/lib/utils";

export type StreamingBrandKey =
  | "crunchyroll"
  | "netflix"
  | "youtube"
  | "prime_video"
  | "disney_plus"
  | "star_plus"
  | "hulu"
  | "bilibili"
  | "hidive"
  | "max"
  | "hbo_max"
  | "tubi"
  | "iqiyi"
  | "apple_tv"
  | "niconico"
  | "twitch"
  | "paramount_plus"
  | "adult_swim";

const BRAND_ALIAS_MAP: Record<string, StreamingBrandKey> = {
  crunchyroll: "crunchyroll",
  netflix: "netflix",
  youtube: "youtube",
  "amazon prime video": "prime_video",
  "prime video": "prime_video",
  "amazon video": "prime_video",
  amazon: "prime_video",
  "disney plus": "disney_plus",
  "disney+": "disney_plus",
  "star+": "star_plus",
  "star plus": "star_plus",
  hulu: "hulu",
  bilibili: "bilibili",
  "bilibili tv": "bilibili",
  "b-global": "bilibili",
  hidive: "hidive",
  max: "max",
  "hbo max": "hbo_max",
  hbo: "hbo_max",
  tubi: "tubi",
  "tubi tv": "tubi",
  iq: "iqiyi",
  iqiyi: "iqiyi",
  "apple tv+": "apple_tv",
  "apple tv": "apple_tv",
  niconico: "niconico",
  "niconico video": "niconico",
  twitch: "twitch",
  "paramount+": "paramount_plus",
  "paramount plus": "paramount_plus",
  "adult swim": "adult_swim",
};

/**
 * Normalizes an AniList / library streaming provider name into a canonical
 * brand key when an inline official vector logo tile is available.
 */
export function resolveStreamingBrandKey(siteName: string): StreamingBrandKey | null {
  const normalized = siteName.trim().toLowerCase().replace(/\s+/g, " ");
  return BRAND_ALIAS_MAP[normalized] ?? null;
}

const CRUNCHYROLL_PATH =
  "M2.909 13.436C2.914 7.61 7.642 2.893 13.468 2.898c5.576.005 10.137 4.339 10.51 9.819q.021-.351.022-.706C24.007 5.385 18.64.006 12.012 0S.007 5.36 0 11.988 5.36 23.994 11.988 24q.412 0 .815-.027c-5.526-.338-9.9-4.928-9.894-10.538Zm16.284.155a4.1 4.1 0 0 1-4.095-4.103 4.1 4.1 0 0 1 2.712-3.855 8.95 8.95 0 0 0-4.187-1.037 9.007 9.007 0 1 0 8.997 9.016q-.001-.847-.15-1.651a4.1 4.1 0 0 1-3.278 1.63Z";
const NETFLIX_PATH =
  "m5.398 0 8.348 23.602c2.346.059 4.856.398 4.856.398L10.113 0H5.398zm8.489 0v9.172l4.715 13.33V0h-4.715zM5.398 1.5V24c1.873-.225 2.81-.312 4.715-.398V14.83L5.398 1.5z";
const YOUTUBE_PATH =
  "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z";
const BILIBILI_PATH =
  "M17.813 4.653h.854c1.51.054 2.769.578 3.773 1.574 1.004.995 1.524 2.249 1.56 3.76v7.36c-.036 1.51-.556 2.769-1.56 3.773s-2.262 1.524-3.773 1.56H5.333c-1.51-.036-2.769-.556-3.773-1.56S.036 18.858 0 17.347v-7.36c.036-1.511.556-2.765 1.56-3.76 1.004-.996 2.262-1.52 3.773-1.574h.774l-1.174-1.12a1.234 1.234 0 0 1-.373-.906c0-.356.124-.658.373-.907l.027-.027c.267-.249.573-.373.92-.373.347 0 .653.124.92.373L9.653 4.44c.071.071.134.142.187.213h4.267a.836.836 0 0 1 .16-.213l2.853-2.747c.267-.249.573-.373.92-.373.347 0 .662.151.929.4.267.249.391.551.391.907 0 .355-.124.657-.373.906zM5.333 7.24c-.746.018-1.373.276-1.88.773-.506.498-.769 1.13-.786 1.894v7.52c.017.764.28 1.395.786 1.893.507.498 1.134.756 1.88.773h13.334c.746-.017 1.373-.275 1.88-.773.506-.498.769-1.129.786-1.893v-7.52c-.017-.765-.28-1.396-.786-1.894-.507-.497-1.134-.755-1.88-.773zM8 11.107c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c0-.373.129-.689.386-.947.258-.257.574-.386.947-.386zm8 0c.373 0 .684.124.933.373.25.249.383.569.4.96v1.173c-.017.391-.15.711-.4.96-.249.25-.56.374-.933.374s-.684-.125-.933-.374c-.25-.249-.383-.569-.4-.96V12.44c.017-.391.15-.711.4-.96.249-.249.56-.373.933-.373Z";
const MAX_WORDMARK_PATH =
  "M3.784 8.716c-.655 0-1.32.29-2.173.946v-.78H0v6.236h1.715V11.24c.749-.592 1.091-.78 1.372-.78.333 0 .551.209.551.729v3.928h1.715V11.23c.748-.582 1.081-.769 1.372-.769.333 0 .55.208.55.728v3.928H8.99v-4.53c0-1.403-.8-1.871-1.57-1.871-.654 0-1.32.27-2.192.936-.28-.697-.894-.936-1.444-.936zm8.689 0c-1.705 0-3.118 1.466-3.118 3.284 0 1.82 1.413 3.285 3.118 3.285.842 0 1.57-.312 2.131-.988v.82h1.632V8.883h-1.632v.822c-.561-.676-1.29-.988-2.131-.988zm4.064.166c.707 1.102 1.507 2.09 2.443 3.077a26.593 26.593 0 0 0-2.443 3.16h2.069a13.603 13.603 0 0 1 1.673-2.183 14.067 14.067 0 0 1 1.632 2.182H24a25.142 25.142 0 0 0-2.432-3.16A23.918 23.918 0 0 0 24 8.883h-2.047a14.65 14.65 0 0 1-1.674 2.11 13.357 13.357 0 0 1-1.674-2.11zm-3.804 1.279c1.018 0 1.84.82 1.84 1.84a1.837 1.837 0 0 1-1.84 1.839c-1.019 0-1.84-.82-1.84-1.84 0-1.018.821-1.84 1.84-1.84zm0 .415c-.78 0-1.414.633-1.414 1.423s.634 1.424 1.413 1.424c.78 0 1.414-.634 1.414-1.424s-.634-1.424-1.414-1.424z";
const TUBI_PATH =
  "M16.696 15.272v-.752c.4.548 1.107.917 1.934.917 1.475 0 2.28-.956 2.28-2.865 0-1.714-.893-2.858-2.235-2.858-.851 0-1.55.347-1.979.908v-2.06h-2.674v6.71zm1.57-2.614c0 .827-.337 1.275-.827 1.275-.486 0-.837-.452-.837-1.275s.342-1.28.837-1.28c.495 0 .828.452.828 1.28zM6.94 9.988v3.6c0 1.236.754 1.841 1.955 1.841.959 0 1.625-.396 2.028-1.064v.91h2.597V9.989h-2.675v3.14c0 .493-.346.693-.666.693-.321 0-.568-.192-.568-.655V9.989Zm14.39 0H24v5.276h-2.67ZM6.553 11.136c0 .781-.635 1.415-1.42 1.415-.783 0-1.419-.634-1.419-1.415 0-.782.636-1.415 1.42-1.415.784 0 1.42.633 1.42 1.415zM3.49 9.702v2.668c.005.653.327.924.976.924.225 0 .526-.053.672-.166v1.931c-.49.243-.869.378-1.535.378 0 0-.069 0-.18-.006l-.003.006c-1.614 0-2.51-1.035-2.482-2.686v-.47H0V9.99h.92V8.563h2.569Z";
const APPLE_TV_PATH =
  "M20.57 17.735h-1.815l-3.34-9.203h1.633l2.02 5.987c.075.231.273.9.586 2.012l.297-.997.33-1.006 2.094-6.004H24zm-5.344-.066a5.76 5.76 0 0 1-1.55.207c-1.23 0-1.84-.693-1.84-2.087V9.646h-1.063V8.532h1.121V7.081l1.476-.602v2.062h1.707v1.113H13.38v5.805c0 .446.074.75.214.932.14.182.396.264.75.264.207 0 .495-.041.883-.115zm-7.29-5.343c.017 1.764 1.55 2.358 1.567 2.366-.017.042-.248.842-.808 1.658-.487.71-.99 1.418-1.79 1.435-.783.016-1.03-.462-1.93-.462-.89 0-1.17.445-1.913.478-.758.025-1.344-.775-1.838-1.484-.998-1.451-1.765-4.098-.734-5.88.51-.89 1.426-1.451 2.416-1.46.75-.016 1.468.512 1.93.512.461 0 1.327-.627 2.234-.536.38.016 1.452.157 2.136 1.154-.058.033-1.278.743-1.27 2.219M6.468 7.988c.404-.495.685-1.18.61-1.864-.585.025-1.294.388-1.723.883-.38.437-.71 1.138-.619 1.806.652.05 1.328-.338 1.732-.825Z";
const NICONICO_PATH =
  "M.4787 7.534v12.1279A2.0213 2.0213 0 0 0 2.5 21.6832h2.3888l1.323 2.0948a.4778.4778 0 0 0 .4043.2205.4778.4778 0 0 0 .441-.2205l1.323-2.0948h6.9828l1.323 2.0948a.4778.4778 0 0 0 .441.2205c.1838 0 .3308-.0735.4043-.2205l1.323-2.0948h2.6462a2.0213 2.0213 0 0 0 2.0213-2.0213V7.5339a2.0213 2.0213 0 0 0-2.0213-1.9845h-7.681l4.4468-4.4469L17.1637 0l-5.1452 5.1452L6.8 0 5.6973 1.1025l4.4102 4.4102H2.5367a2.0213 2.0213 0 0 0-2.058 2.058z";
const TWITCH_PATH =
  "M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z";
const PARAMOUNT_PLUS_PATH =
  "M16.347 21.373c.057-.084.151-.314-.025-.74l-.53-1.428c-.073-.182.084-.293.19-.173 0 0 1.004 1.157 1.264 1.64l.495.822c.425.028 1.6.06 2.732.06a3.26 3.26 0 0 1-.316-.364c-1.93-2.392-3.154-3.724-3.166-3.737-.391-.426-.572-.508-.87-.643a4.82 4.82 0 0 1-.138-.065v.364c0 .047-.057.073-.086.022l-2.846-5.001a1.598 1.598 0 0 0-.508-.587l-.277-.194-1.354 3.123c.212 0 .354.216.27.409l-1.25 2.893h1.147c.443 0 .883.087 1.294.255l.302.125s-.913 1.878-.913 2.867c0 .181.028.362.075.534h2.104l-.096-.595s1.266.294 2.502.413M12 2.437c-6.627 0-12 5.373-12 12 0 2.669.873 5.133 2.346 7.126.503-.218.783-.542.983-.791l2.234-2.858a.467.467 0 0 1 .179-.138l.336-.146 3.674-4.659.534-.417 1.094-1.524a.482.482 0 0 1 .101-.102l.478-.347a.34.34 0 0 1 .398-.004l.578.407c.308.216.557.504.726.84l2.322 4.077c.051.09.09.129.182.174.454.227.732.268 1.33.913.277.304 1.495 1.666 3.203 3.784.236.318.538.588.963.783A11.948 11.948 0 0 0 24 14.437c0-6.627-5.373-12-12-12M3.236 15.1l-.778-.253-.48.662v-.818l-.778-.253.778-.253v-.818l.48.662.778-.253-.48.662Zm-.185 2.676-.252.778-.253-.778h-.818l.661-.481-.253-.777.663.48.66-.48-.252.777.662.481Zm.156-6.195.253.778-.661-.48-.663.48.253-.778-.66-.48h.817l.253-.778.252.777h.818Zm1.314-1.76L4.04 9.16l-.778.253.48-.661-.48-.663.778.254.48-.662v.818l.778.253-.777.252Zm2.045-2.862-.253.777-.252-.777h-.818l.662-.48-.253-.778.661.48.661-.48-.252.777.662.48Zm2.577-1.313-.48.661V5.49l-.779-.254.778-.253v-.817l.48.66.78-.253-.481.663.48.66zm3.265-.75.253.778-.661-.48-.662.48.252-.777-.66-.481h.818L12 3.637l.252.778h.818zm2.93.595v.816l-.481-.661-.777.252.48-.662-.48-.662.777.253.48-.66v.817l.779.252zm5.426 8.285.778.253.48-.662v.818l.778.253-.778.253v.818l-.48-.662-.778.253.48-.662zm-3.077-6.04-.253-.777h-.818l.662-.48-.253-.778.662.48.662-.48-.254.778.662.48h-.818zm1.792 2.086v-.818l-.777-.252.777-.253V7.68l.481.662.777-.254-.48.663.48.66-.777-.252zm1.469 1.278.253-.777.254.777h.816l-.66.481.252.778-.662-.48-.661.48.253-.778-.662-.48zm.506 6.676-.253.778-.253-.778h-.817l.662-.481-.253-.777.66.48.663-.48-.253.777.661.481zm-12.08-.615.76-1.588c.024-.048-.032-.108-.067-.067l-.664.668c-.313.329-.847 1.25-.95 1.421l-.808 1.335a.109.109 0 0 1 .1.162l-.739 1.238c-.18.309.145.523.189.452 1.157-1.868 1.832-1.719 1.832-1.719l.387-.897c.022-.047-.001-.1-.05-.12-.12-.05-.316-.27.01-.885z";

function renderBrandMark(brand: StreamingBrandKey, label: string) {
  switch (brand) {
    case "crunchyroll":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#F47521] p-[2px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={CRUNCHYROLL_PATH} fill="#FFFFFF" />
          </svg>
        </span>
      );
    case "netflix":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-black p-[2.5px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={NETFLIX_PATH} fill="#E50914" />
          </svg>
        </span>
      );
    case "youtube":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-white p-[2px] ring-1 ring-inset ring-black/15"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={YOUTUBE_PATH} fill="#FF0000" />
          </svg>
        </span>
      );
    case "prime_video":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#00A8E1]"
        >
          <svg viewBox="0 0 24 24" fill="none" className="size-full" aria-hidden>
            <title>{label}</title>
            {/* Letter 'p' + 'r' + 'i' */}
            <path
              fill="#FFFFFF"
              fillRule="evenodd"
              clipRule="evenodd"
              d="M1.65 6.0H2.78V6.52C3.1 6.12 3.56 5.9 4.1 5.9C5.08 5.9 5.72 6.76 5.72 8.08C5.72 9.4 5.08 10.25 4.1 10.25C3.56 10.25 3.1 10.02 2.78 9.62V11.85H1.65V6.0ZM3.72 7.0C3.14 7.0 2.78 7.45 2.78 8.08C2.78 8.7 3.14 9.15 3.72 9.15C4.28 9.15 4.62 8.7 4.62 8.08C4.62 7.45 4.28 7.0 3.72 7.0ZM6.45 6.0H7.58V6.68C7.86 6.18 8.28 5.92 8.85 5.92H9.08V7.08H8.78C8.06 7.08 7.58 7.5 7.58 8.32V10.2H6.45V6.0ZM9.65 4.05H10.78V5.15H9.65V4.05ZM9.65 6.0H10.78V10.2H9.65V6.0Z"
            />
            {/* Letter 'm' */}
            <path
              fill="#FFFFFF"
              d="M11.5 10.2V6.0H12.6V6.45Q13.05 5.9 13.7 5.9Q14.3 5.9 14.62 6.42Q15.08 5.9 15.75 5.9Q16.95 5.9 16.95 7.45V10.2H15.85V7.65Q15.85 6.95 15.25 6.95Q14.7 6.95 14.7 7.65V10.2H13.65V7.65Q13.65 6.95 13.08 6.95Q12.58 6.95 12.58 7.65V10.2H11.5Z"
            />
            {/* Letter 'e' */}
            <path
              fill="#FFFFFF"
              fillRule="evenodd"
              clipRule="evenodd"
              d="M22.18 8.45H19.05C19.15 9.05 19.6 9.35 20.22 9.35C20.72 9.35 21.12 9.18 21.48 8.9L22.02 9.65C21.52 10.06 20.9 10.25 20.12 10.25C18.78 10.25 17.9 9.35 17.9 8.08C17.9 6.82 18.78 5.9 20.05 5.9C21.35 5.9 22.18 6.8 22.18 8.15V8.45ZM19.05 7.62H21.08C21.02 7.04 20.62 6.72 20.05 6.72C19.48 6.72 19.12 7.05 19.05 7.62Z"
            />
            {/* Amazon smile arrow */}
            <path
              d="M4.2 15.3c4.5 3.15 11.1 3.15 15.4.2"
              stroke="#FFFFFF"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            <path
              d="M17.8 13.8l2.7 1.3-1.1 2.7"
              stroke="#FFFFFF"
              strokeWidth="1.95"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      );
    case "disney_plus":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#0C162C]"
        >
          <svg viewBox="0 0 24 24" fill="none" className="size-full" aria-hidden>
            <title>{label}</title>
            <path
              d="M4.2 9.4C7.5 4.2 15.8 3.2 19.8 7.6"
              stroke="#39F5FF"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <circle cx="19.8" cy="7.6" r="1.25" fill="#FFFFFF" />
            <path
              d="M5.1 10.6v8.2h3.1c2.5 0 4.1-1.6 4.1-4.1s-1.6-4.1-4.1-4.1H5.1Z"
              stroke="#FFFFFF"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M17.1 11.4v6.6M13.8 14.7h6.6"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </span>
      );
    case "star_plus":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#1A132B]"
        >
          <svg viewBox="0 0 24 24" fill="none" className="size-full" aria-hidden>
            <title>{label}</title>
            <path
              d="M8.8 5.4l1.6 4 4.3.34-3.3 2.8 1.02 4.2-3.62-2.3-3.62 2.3 1.02-4.2-3.3-2.8 4.3-.34Z"
              fill="#FF4F1F"
            />
            <path
              d="M18.3 8.3v5.8M15.4 11.2h5.8"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </span>
      );
    case "hulu":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#0B0C0F]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path
              fill="#1CE783"
              d="M1.7 7.5h1.85v3.4c.42-.5 1-.78 1.65-.78 1.15 0 1.9.8 1.9 2.15v4.33H5.25v-3.7c0-.58-.3-.9-.76-.9-.46 0-.82.34-.94.82v3.78H1.7V7.5Zm6.25 2.75h1.85v3.68c0 .56.28.88.74.88.45 0 .82-.32.95-.82v-3.74h1.85v6.35h-1.78v-.7c-.4.52-.95.84-1.62.84-1.16 0-1.99-.84-1.99-2.2v-4.29Zm6.25-2.75h1.85v9.1H14.2V7.5Zm2.7 2.75h1.85v3.68c0 .56.28.88.74.88.45 0 .82-.32.95-.82v-3.74h1.85v6.35h-1.78v-.7c-.4.52-.95.84-1.62.84-1.16 0-1.99-.84-1.99-2.2v-4.29Z"
            />
          </svg>
        </span>
      );
    case "bilibili":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#00A1D6] p-[2.5px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={BILIBILI_PATH} fill="#FFFFFF" />
          </svg>
        </span>
      );
    case "hidive":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#00AEEF]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path
              fill="#FFFFFF"
              d="M4.4 6.2h2.4v4.6h4.4V6.2h2.4v11.6h-2.4v-4.7H6.8v4.7H4.4V6.2Zm12.4 0h2.8v11.6h-2.8V6.2Z"
            />
          </svg>
        </span>
      );
    case "max":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#002BE7] p-[2px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={MAX_WORDMARK_PATH} fill="#FFFFFF" />
          </svg>
        </span>
      );
    case "hbo_max":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#5A0E82] p-[2px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={MAX_WORDMARK_PATH} fill="#FFFFFF" />
          </svg>
        </span>
      );
    case "tubi":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#7408FF] p-[2px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={TUBI_PATH} fill="#FFFF13" />
          </svg>
        </span>
      );
    case "iqiyi":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#00CC36]"
        >
          <svg viewBox="0 0 24 24" fill="none" className="size-full" aria-hidden>
            <title>{label}</title>
            <circle cx="6.2" cy="7" r="1.4" fill="#FFFFFF" />
            <rect x="5" y="10" width="2.4" height="7.6" rx="0.9" fill="#FFFFFF" />
            <circle cx="14.5" cy="12.6" r="4.4" stroke="#FFFFFF" strokeWidth="2.3" />
            <path d="M15.8 14.3l3.1 3.3" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
          </svg>
        </span>
      );
    case "apple_tv":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-black p-[2.5px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={APPLE_TV_PATH} fill="#FFFFFF" />
          </svg>
        </span>
      );
    case "niconico":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#252525] p-[2.5px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={NICONICO_PATH} fill="#FFFFFF" />
          </svg>
        </span>
      );
    case "twitch":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#9146FF] p-[2.5px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={TWITCH_PATH} fill="#FFFFFF" />
          </svg>
        </span>
      );
    case "paramount_plus":
      return (
        <span
          aria-hidden
          className="inline-flex size-full items-center justify-center bg-[#0064FF] p-[2px]"
        >
          <svg viewBox="0 0 24 24" className="size-full" aria-hidden>
            <title>{label}</title>
            <path d={PARAMOUNT_PLUS_PATH} fill="#FFFFFF" />
          </svg>
        </span>
      );
    case "adult_swim":
      return (
        <span aria-hidden className="inline-flex size-full items-center justify-center bg-black">
          <svg viewBox="0 0 24 24" fill="none" className="size-full" aria-hidden>
            <title>{label}</title>
            <path
              d="M5.2 6.8H3.4v10.4h1.8M18.8 6.8h1.8v10.4h-1.8"
              stroke="#FFFFFF"
              strokeWidth="1.7"
              strokeLinecap="square"
            />
            <path
              fill="#FFFFFF"
              d="M7.1 10.6c.4-.55 1.1-.8 1.9-.8 1.25 0 2.05.72 2.05 1.95v3.25H9.55v-.6c-.38.48-.92.72-1.55.72-1.02 0-1.72-.62-1.72-1.58 0-.96.76-1.56 2.08-1.65l1.14-.08v-.18c0-.5-.35-.82-.95-.82-.48 0-.86.18-1.15.52l-.3-.73Zm2.4 2.2-.92.08c-.62.05-.95.28-.95.64 0 .38.3.62.76.62.64 0 1.11-.42 1.11-1.02v-.32Zm7.4-2.05c-.38-.52-1-.78-1.78-.78-1.22 0-2.08.66-2.08 1.64 0 .92.64 1.38 1.82 1.62l.72.15c.56.12.78.3.78.58 0 .36-.4.62-1 .62-.62 0-1.12-.24-1.46-.68l-1.1.82c.46.72 1.35 1.12 2.48 1.12 1.38 0 2.34-.72 2.34-1.74 0-.9-.62-1.42-1.84-1.68l-.72-.14c-.54-.12-.74-.28-.74-.54 0-.32.34-.54.86-.54.52 0 .92.18 1.18.54l1.02-.64Z"
            />
          </svg>
        </span>
      );
  }
}

type Props = {
  name: string;
  proxiedIconUrl?: string | null;
  color?: string | null;
  className?: string;
};

/**
 * Renders an official vector brand tile for known streaming platforms, or a
 * contrast-safe tinted tile hosting AniList's white-silhouette PNG icon (or
 * initial monogram when no icon URL exists).
 */
export function StreamingBrandIcon({ name, proxiedIconUrl, color, className }: Props) {
  const brand = resolveStreamingBrandKey(name);
  if (brand) {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-flex size-[18px] shrink-0 items-center justify-center overflow-hidden rounded-[4px] leading-none shadow-xs",
          className,
        )}
      >
        {renderBrandMark(brand, name)}
      </span>
    );
  }

  const tileBg = resolveProviderTileColor(color);

  if (proxiedIconUrl) {
    return (
      <span
        aria-hidden
        style={{ backgroundColor: tileBg }}
        className={cn(
          "inline-flex size-[18px] shrink-0 items-center justify-center overflow-hidden rounded-[4px] p-[2px] ring-1 ring-inset ring-white/10",
          className,
        )}
      >
        {/* biome-ignore lint/performance/noImgElement: tiny external provider logo via our /api/img proxy. */}
        <img src={proxiedIconUrl} alt="" className="size-full object-contain" loading="lazy" />
      </span>
    );
  }

  const initial = name.trim().charAt(0).toUpperCase() || "?";

  return (
    <span
      aria-hidden
      style={{ backgroundColor: tileBg }}
      className={cn(
        "inline-flex size-[18px] shrink-0 items-center justify-center overflow-hidden rounded-[4px] text-[10px] font-bold leading-none text-white ring-1 ring-inset ring-white/10",
        className,
      )}
    >
      {initial}
    </span>
  );
}
