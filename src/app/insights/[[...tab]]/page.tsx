import { notFound } from "next/navigation";
import InsightsPage, { INSIGHT_TABS, type InsightTab } from "../InsightsPage";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) {
  const { tab } = await params;
  const id = (tab?.[0] ?? "expenses") as InsightTab;
  if ((tab && tab.length > 1) || !INSIGHT_TABS.some((t) => t.id === id)) notFound();
  return <InsightsPage tab={id} />;
}
