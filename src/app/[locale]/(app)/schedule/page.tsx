import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { getWeeklySchedule, ScheduleView } from "@/features/schedule";
import { loadingDemoDelay } from "@/lib/loading-demo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "schedule" });
  return {
    title: t("title"),
    description: t("subtitle"),
  };
}

export default async function SchedulePage() {
  await loadingDemoDelay();
  const data = await getWeeklySchedule();
  return <ScheduleView data={data} />;
}
