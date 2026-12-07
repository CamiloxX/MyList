import { ArrowLeftIcon, Building2Icon, CheckCircle2Icon, UserIcon } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import { cn } from "@/lib/utils";
import type { CreditEntityDetail } from "../types";
import { CreditEntityGrid } from "./credit-entity-grid";

/**
 * Full profile/filmography view for an actor, director, creator, or studio,
 * showing biography, library progress bar ("Vistos: X de Y"), and works grid.
 */
export async function CreditEntityView({ detail }: { detail: CreditEntityDetail }) {
  const t = await getTranslations();
  const imageSrc = normalizePosterSrc(detail.imageUrl);
  const total = detail.works.length;
  const pct = total > 0 ? Math.round((detail.watchedCount / total) * 100) : 0;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
      <div className="flex items-center gap-2">
        <Link
          href="/library"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1.5")}
        >
          <ArrowLeftIcon className="size-4" aria-hidden />
          {t("credits.backToLibrary")}
        </Link>
      </div>

      <header className="grid grid-cols-1 gap-6 rounded-2xl border bg-card/60 p-5 shadow-xs sm:p-7 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-center">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <div
            className={cn(
              "relative shrink-0 overflow-hidden rounded-2xl border shadow-sm",
              detail.isLogoImage
                ? "aspect-[3/2] w-36 bg-white dark:bg-zinc-100"
                : "aspect-[3/4] w-28 bg-muted sm:w-32",
            )}
          >
            {imageSrc ? (
              <Image
                src={imageSrc}
                alt={detail.name}
                fill
                sizes="144px"
                unoptimized={!isNextImageOptimizable(imageSrc)}
                className={detail.isLogoImage ? "object-contain p-3" : "object-cover"}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-muted-foreground/60">
                {detail.entityKind === "person" ? (
                  <UserIcon className="size-10" aria-hidden />
                ) : (
                  <Building2Icon className="size-10" aria-hidden />
                )}
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{t(`credits.entityKinds.${detail.entityKind}`)}</Badge>
              {detail.subtitle ? (
                <span className="text-xs text-muted-foreground">{detail.subtitle}</span>
              ) : null}
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{detail.name}</h1>
            {detail.nativeName && detail.nativeName !== detail.name ? (
              <p className="text-sm text-muted-foreground">{detail.nativeName}</p>
            ) : null}
            {detail.description ? (
              <p className="mt-1 line-clamp-5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {detail.description}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border bg-background/80 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
              <CheckCircle2Icon className="size-4 text-emerald-600" aria-hidden />
              {t("credits.progressTitle")}
            </span>
            <span className="text-sm font-bold tabular-nums text-primary">{pct}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {t("credits.watchedOfTotal", { watched: detail.watchedCount, total })}
          </p>
          {detail.inLibraryCount > 0 ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              {t("credits.inLibraryCount", { count: detail.inLibraryCount })}
            </p>
          ) : null}
        </div>
      </header>

      <CreditEntityGrid works={detail.works} />
    </div>
  );
}
