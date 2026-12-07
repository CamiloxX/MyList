import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  CreditEntityView,
  creditRouteParamsSchema,
  getCreditEntityDetail,
} from "@/features/credits";
import { loadingDemoDelay } from "@/lib/loading-demo";

export const dynamic = "force-dynamic";

type CreditPageProps = {
  params: Promise<{
    locale: string;
    source: string;
    entityKind: string;
    entityId: string;
  }>;
};

export async function generateMetadata({ params }: CreditPageProps): Promise<Metadata> {
  const rawParams = await params;
  const parsed = creditRouteParamsSchema.safeParse(rawParams);
  if (!parsed.success) return {};

  const detail = await getCreditEntityDetail(
    parsed.data.source,
    parsed.data.entityKind,
    parsed.data.entityId,
  );
  if (!detail) return {};

  return {
    title: detail.name,
    description: detail.description ?? undefined,
  };
}

export default async function CreditEntityPage({ params }: CreditPageProps) {
  await loadingDemoDelay();
  const rawParams = await params;
  const parsed = creditRouteParamsSchema.safeParse(rawParams);
  if (!parsed.success) {
    notFound();
  }

  const detail = await getCreditEntityDetail(
    parsed.data.source,
    parsed.data.entityKind,
    parsed.data.entityId,
  );
  if (!detail) {
    notFound();
  }

  return <CreditEntityView detail={detail} />;
}
