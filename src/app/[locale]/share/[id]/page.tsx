import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ListCover } from "@/features/lists/components/list-cover";
import { OfficialBadge } from "@/features/lists/components/official-badge";
import { getSharedList } from "@/features/lists/queries";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeOptimizableUrl(raw: string | null | undefined): string | null {
  const normalized = normalizePosterSrc(raw);
  return normalized && isNextImageOptimizable(normalized) ? normalized : null;
}

/**
 * Social preview: when the share link is pasted into WhatsApp / X / etc. it
 * shows the list's cover (or first poster) + name as a rich card.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (!UUID_RE.test(id)) return {};
  const list = await getSharedList(id);
  if (!list) return {};

  const image =
    normalizePosterSrc(list.coverUrl) ??
    list.items.map((i) => normalizePosterSrc(i.poster_url)).find((u): u is string => Boolean(u)) ??
    undefined;
  const description = list.description ?? undefined;
  return {
    title: list.name,
    description,
    openGraph: {
      title: list.name,
      description,
      type: "website",
      images: image ? [{ url: image }] : undefined,
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: list.name,
      description,
      images: image ? [image] : undefined,
    },
  };
}

export default async function SharedListPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  if (!UUID_RE.test(id)) notFound();
  const list = await getSharedList(id);
  if (!list) notFound();

  const t = await getTranslations();
  const safeCoverUrl = safeOptimizableUrl(list.coverUrl);
  const safeCoverPosters = list.items
    .map((i) => safeOptimizableUrl(i.poster_url))
    .filter((p): p is string => Boolean(p));

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <ListCover
        coverUrl={safeCoverUrl}
        seed={id}
        posterUrls={safeCoverPosters}
        className="h-40 w-full rounded-xl sm:h-52"
        sizes="(min-width: 768px) 768px, 100vw"
      />

      <header className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <span className="min-w-0 break-words">{list.name}</span>
          {list.isOfficial ? (
            <OfficialBadge label={t("lists.official.verified")} className="size-5" />
          ) : null}
        </h1>
        {list.description ? (
          <p className="text-sm text-muted-foreground">{list.description}</p>
        ) : null}
        <p className="text-xs text-muted-foreground">
          {t("lists.itemCount", { count: list.items.length })}
        </p>
      </header>

      {list.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("lists.emptyList")}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {list.items.map((item) => {
            const posterSrc = normalizePosterSrc(item.poster_url);
            return (
              <li key={item.id} className="flex flex-col gap-1.5">
                <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-muted">
                  {posterSrc ? (
                    <Image
                      src={posterSrc}
                      alt={t("posters.alt", { title: item.title })}
                      fill
                      sizes="(min-width: 640px) 160px, 33vw"
                      className="object-cover"
                      unoptimized={!isNextImageOptimizable(posterSrc)}
                    />
                  ) : null}
                </div>
                <span className="truncate text-xs font-medium">{item.title}</span>
              </li>
            );
          })}
        </ul>
      )}

      <footer className="pt-4 text-center text-xs text-muted-foreground">
        {t("lists.share.poweredBy")}
      </footer>
    </div>
  );
}
