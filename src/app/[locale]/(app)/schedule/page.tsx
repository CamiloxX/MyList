import { getWeeklySchedule, ScheduleView } from "@/features/schedule";
import { loadingDemoDelay } from "@/lib/loading-demo";

export const dynamic = "force-dynamic";

export default async function SchedulePage() {
  await loadingDemoDelay();
  const data = await getWeeklySchedule();
  return <ScheduleView data={data} />;
}
