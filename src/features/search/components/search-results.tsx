import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { getLibraryItemKeys, libraryItemKey } from "@/features/library/queries";
import { searchTmdb } from "@/lib/tmdb/search";
import { MediaCard } from "./media-card";

export async function SearchResults({ query }: { query: string }) {
  const [tmdbOutcome, libraryKeys, t, tErrors] = await Promise.all([
    searchTmdb(query)
      .then((data) => ({ ok: true as const, data }))
      .catch(() => ({ ok: false as const })),
    getLibraryItemKeys().catch(() => new Set<string>()),
    getTranslations("search"),
    getTranslations("errors"),
  ]);

  if (!tmdbOutcome.ok) {
    return <EmptyState title={tErrors("title")} description={tErrors("description")} />;
  }

  const results = tmdbOutcome.data;

  if (results.length === 0) {
    return <EmptyState title={t("noResultsTmdb", { query })} />;
  }

  return (
    <ul className="flex flex-col gap-3">
      {results.map((item) => (
        <li key={`${item.media_type}-${item.id}`}>
          <MediaCard
            item={item}
            alreadyAdded={libraryKeys.has(
              libraryItemKey({ source: "tmdb", sourceId: String(item.id), kind: item.media_type }),
            )}
          />
        </li>
      ))}
    </ul>
  );
}
