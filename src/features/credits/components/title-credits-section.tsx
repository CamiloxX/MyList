import { Building2Icon, ClapperboardIcon, UserIcon, UsersIcon } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { HorizontalRail } from "@/components/horizontal-rail";
import { Link } from "@/i18n/navigation";
import { isNextImageOptimizable, normalizePosterSrc } from "@/lib/image-domains";
import { getTitleCredits } from "../queries";
import type { CastMember, CreditChip } from "../types";

type Props = {
  source: string;
  kind: string;
  sourceId: string;
};

function ChipLink({ chip }: { chip: CreditChip }) {
  return (
    <Link
      href={chip.href}
      className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-border/80 bg-card/70 px-3 py-1.5 text-xs font-medium text-foreground shadow-xs transition-colors hover:border-primary/45 hover:bg-accent/70"
    >
      <span className="truncate">{chip.name}</span>
      {chip.roleLabel ? (
        <span className="truncate text-[11px] font-normal text-muted-foreground">
          · {chip.roleLabel}
        </span>
      ) : null}
    </Link>
  );
}

function CastCard({ member }: { member: CastMember }) {
  const imageSrc = normalizePosterSrc(member.imageUrl);

  const inner = (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border bg-muted/60 shadow-xs">
        {imageSrc ? (
          <Image
            src={imageSrc}
            alt={member.name}
            fill
            sizes="(min-width: 640px) 128px, 112px"
            unoptimized={!isNextImageOptimizable(imageSrc)}
            className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/60">
            <UserIcon className="size-8" aria-hidden />
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-xs font-semibold leading-tight group-hover:text-primary">
          {member.name}
        </span>
        {member.character ? (
          <span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
            {member.character}
          </span>
        ) : null}
      </div>
    </div>
  );

  if (!member.href) {
    return <div className="w-28 shrink-0 snap-start sm:w-32">{inner}</div>;
  }

  return (
    <Link href={member.href} className="group w-28 shrink-0 snap-start sm:w-32">
      {inner}
    </Link>
  );
}

/**
 * Renders clickable director/creator chips, studio/network chips, and a horizontal
 * cast/seiyuu carousel for a title detail page. Returns null if no credits exist.
 */
export async function TitleCreditsSection({ source, kind, sourceId }: Props) {
  const credits = await getTitleCredits(source, kind, sourceId);
  if (!credits) return null;

  const t = await getTranslations();
  const creatorLabel = kind === "movie" ? t("credits.directedBy") : t("credits.createdBy");

  return (
    <section className="flex min-w-0 max-w-full flex-col gap-5">
      {credits.creators.length > 0 || credits.studios.length > 0 ? (
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {credits.creators.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <ClapperboardIcon className="size-3.5" aria-hidden />
                {creatorLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {credits.creators.map((chip) => (
                  <ChipLink key={`${chip.entityKind}-${chip.id}`} chip={chip} />
                ))}
              </div>
            </div>
          ) : null}

          {credits.studios.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Building2Icon className="size-3.5" aria-hidden />
                {t("credits.studioLabel")}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {credits.studios.map((chip) => (
                  <ChipLink key={`${chip.entityKind}-${chip.id}`} chip={chip} />
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {credits.cast.length > 0 ? (
        <HorizontalRail
          prevLabel={t("carousel.scrollPrev")}
          nextLabel={t("carousel.scrollNext")}
          header={
            <div className="flex items-center gap-2">
              <UsersIcon className="size-4 text-primary" aria-hidden />
              <h2 className="text-lg font-semibold tracking-tight">{t("credits.castTitle")}</h2>
            </div>
          }
        >
          {credits.cast.map((member) => (
            <CastCard key={member.key} member={member} />
          ))}
        </HorizontalRail>
      ) : null}
    </section>
  );
}
