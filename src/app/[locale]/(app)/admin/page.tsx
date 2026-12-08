import { getTranslations } from "next-intl/server";
import { AdminBadgesPanel } from "@/features/admin/components/admin-badges-panel";
import { AdminOfficialListsPanel } from "@/features/admin/components/admin-official-lists-panel";
import { GrantBadgesPanel } from "@/features/admin/components/grant-badges-panel";
import { getBadgesForAdmin, isCurrentUserAdmin } from "@/features/admin/queries";
import { getUserLists } from "@/features/lists/queries";
import { redirect } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!(await isCurrentUserAdmin())) {
    redirect({ href: "/library", locale });
  }

  const t = await getTranslations("admin");
  const [badges, myLists] = await Promise.all([getBadgesForAdmin(), getUserLists()]);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-base font-medium">{t("badges.title")}</h2>
        <AdminBadgesPanel badges={badges} />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-base font-medium">{t("grant.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("grant.subtitle")}</p>
        </div>
        <GrantBadgesPanel badges={badges} />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-base font-medium">{t("official.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("official.subtitle")}</p>
        </div>
        <AdminOfficialListsPanel lists={myLists} />
      </section>
    </div>
  );
}
