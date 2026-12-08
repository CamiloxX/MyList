import { getTranslations } from "next-intl/server";
import { proxyImg } from "@/lib/img-proxy";
import { StreamingBrandIcon } from "./streaming-brand-icon";

type Item = {
  name: string;
  url: string;
  iconUrl: string | null;
  color?: string | null;
};

type Props = {
  items: Item[];
  /** When false, the "Available on" label is omitted (a surrounding heading
   *  already provides it). Defaults to true. */
  withLabel?: boolean;
};

/**
 * Streaming-provider row for an anime (from AniList external links). Each
 * provider deep-links to its own site and pairs its name with an official
 * vector brand tile (or contrast-safe tinted AniList icon / initial badge).
 * Mirrors <ProvidersRow> so anime and TMDB titles match.
 */
export async function AnimeProvidersRow({ items, withLabel = true }: Props) {
  const t = await getTranslations("discover.providersRow");

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {withLabel ? (
        <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {t("label")}
        </span>
      ) : null}
      {items.map((provider) => {
        const icon = proxyImg(provider.iconUrl);
        return (
          <a
            key={provider.url}
            href={provider.url}
            target="_blank"
            rel="noreferrer"
            title={provider.name}
            className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 py-1 pr-2.5 pl-1.5 transition-colors hover:bg-muted"
          >
            <StreamingBrandIcon name={provider.name} proxiedIconUrl={icon} color={provider.color} />
            <span className="text-xs font-medium">{provider.name}</span>
          </a>
        );
      })}
    </div>
  );
}
