import { requirePermission } from "@/lib/auth/session";
import { notFound } from "next/navigation";
import LeasingAgentPage from "../LeasingAgentPage";
import { LA_TABS, type LaTab } from "../tabs";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) {
  await requirePermission("dashboard.leasing_agent");
  const { tab } = await params;
  const id = (tab?.[0] ?? "overview") as LaTab;
  if ((tab && tab.length > 1) || !LA_TABS.some((t) => t.id === id)) notFound();
  return <LeasingAgentPage tab={id} />;
}
