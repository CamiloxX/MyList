import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { LibrarySearchInput } from "@/features/library/components/library-search-input";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { RATINGS_COOKIE, ratingsEnabledFromCookie } from "../ratings-prefs";
import { RatingsToggle } from "./ratings-toggle";

type Props = {
  defaultQuery?: string;
};

/**
 * Top bar for the desktop prototype: library/discover tabs, a search field
 * (reuses the real library search) and a user chip. Server-rendered; the only
 * interactive piece is the search input.
 */
export async function Topbar({ defaultQuery = "" }: Props) {
  const t = await getTranslations();
  const ratingsOn = ratingsEnabledFromCookie((await cookies()).get(RATINGS_COOKIE)?.value);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 border-b bg-background/80 px-4 py-3 backdrop-blur sm:flex-nowrap sm:gap-4 lg:px-6">
      <nav className="flex shrink-0 items-center gap-1">
        <span
          className={cn(
            "rounded-full px-3.5 py-1.5 text-sm font-semibold",
            "bg-primary/10 text-primary",
          )}
        >
          {t("libraryV2.tabs.library")}
        </span>
        <Link
          href="/discover"
          className="rounded-full px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          {t("libraryV2.tabs.discover")}
        </Link>
      </nav>

      {/* Centered search */}
      <div className="order-3 flex w-full justify-center sm:order-2 sm:w-auto sm:flex-1">
        <div className="w-full max-w-md">
          <LibrarySearchInput defaultValue={defaultQuery} />
        </div>
      </div>

      <div className="order-2 flex shrink-0 items-center gap-3 sm:order-3">
        <RatingsToggle initialOn={ratingsOn} />
      </div>
    </div>
  );
}
