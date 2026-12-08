import { getTranslations } from "next-intl/server";
import type { MediaKind } from "@/features/library/status";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { browseGenre, getGenreChips, parseGenre } from "../data";
import { getSourceScore } from "../detail-data";
import type { PosterItem } from "../types";
import { GenreChips } from "./genre-chips";
import { PosterCard } from "./poster-card";
import { Topbar } from "./topbar";

type MediaItem = Database["public"]["Tables"]["media_items"]["Row"];
type GenreRow = { id: string; kind: string; genres: unknown };

function libraryItemToPoster(item: MediaItem): PosterItem {
  return {
    key: item.id,
    title: item.title,
    posterUrl: item.poster_url,
    kind: item.kind as MediaKind,
    meta: item.year ? String(item.year) : undefined,
    href: `/library/${item.id}`,
    score: getSourceScore(item) ?? undefined,
  };
}

/**
 * The desktop library: the user's own titles as poster cards, plus a genre
 * explorer. Recommendations live in Discover ("Para ti"), not here — the
 * library is about what you already track.
 */
export async function DesktopLibrary({
  searchParams,
}: {
  searchParams: { q?: string; genre?: string };
}) {
  const queryText = searchParams.q?.trim() ?? "";
  const rawGenre = searchParams.genre;
  const selection = parseGenre(rawGenre);

  const [t, supabase] = await Promise.all([getTranslations("libraryV2"), createClient()]);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const escapedQuery = queryText ? queryText.replace(/[\\%_]/g, (m) => `\\${m}`) : "";

  const itemsPromise: Promise<MediaItem[]> =
    selection || !user
      ? Promise.resolve([])
      : fetchAllRows<MediaItem>((from, to) => {
          let query = supabase
            .from("media_items")
            .select("*")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false });
          if (escapedQuery) {
            query = query.or(
              `title.ilike.%${escapedQuery}%,original_title.ilike.%${escapedQuery}%`,
            );
          }
          return query.range(from, to) as unknown as PromiseLike<{
            data: MediaItem[] | null;
            error: { message: string } | null;
          }>;
        });

  // When rendering unfiltered library items (!selection && !queryText), reuse the
  // full items scan for genre mining instead of querying media_items twice.
  const needsSeparateGenreQuery = Boolean(user && (selection || escapedQuery));
  const genreRowsPromise: Promise<GenreRow[]> =
    needsSeparateGenreQuery && user
      ? fetchAllRows<GenreRow>(
          (from, to) =>
            supabase
              .from("media_items")
              .select("id, kind, genres")
              .eq("user_id", user.id)
              .order("id", { ascending: true })
              .range(from, to) as unknown as PromiseLike<{
              data: GenreRow[] | null;
              error: { message: string } | null;
            }>,
        )
      : Promise.resolve([]);

  const browsePromise: Promise<PosterItem[]> = selection
    ? browseGenre(selection).catch(() => [])
    : Promise.resolve([]);

  const [items, separateGenreRows, browseItems] = await Promise.all([
    itemsPromise,
    genreRowsPromise,
    browsePromise,
  ]);

  const genreRows: ReadonlyArray<{ kind: string; genres: unknown }> = needsSeparateGenreQuery
    ? separateGenreRows
    : items;

  const chips = await getGenreChips(genreRows);
  const activeGenreLabel = selection
    ? (chips.find((c) => c.value === `${selection.kind}:${selection.id}`)?.label ?? null)
    : null;

  const libraryItems = items.map(libraryItemToPoster);
  const baseParams: Record<string, string> = queryText ? { q: queryText } : {};

  return (
    <>
      <Topbar defaultQuery={queryText} />

      <main className="flex flex-1 flex-col gap-10 px-4 py-6 pb-24 md:pb-6 lg:px-6">
        {selection ? (
          <section className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold tracking-tight">{t("genres")}</h2>
            <GenreChips
              chips={chips}
              active={`${selection.kind}:${selection.id}`}
              baseParams={baseParams}
            />
            <h3 className="text-sm font-medium text-muted-foreground">
              {t("browsing", { genre: activeGenreLabel ?? "" })}
            </h3>
            <PosterGrid items={browseItems} />
          </section>
        ) : (
          <>
            <section className="flex flex-col gap-4">
              <h2 className="text-lg font-semibold tracking-tight">{t("myLibrary")}</h2>
              <PosterGrid items={libraryItems} />
            </section>

            <section id="genres" className="flex scroll-mt-4 flex-col gap-4">
              <h2 className="text-lg font-semibold tracking-tight">{t("genres")}</h2>
              <GenreChips chips={chips} active={null} baseParams={baseParams} />
            </section>
          </>
        )}
      </main>
    </>
  );
}

function PosterGrid({ items }: { items: PosterItem[] }) {
  return (
    <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-7 xl:grid-cols-8">
      {items.map((item) => (
        <PosterCard key={item.key} item={item} />
      ))}
    </div>
  );
}
