import { requirePermission } from "@/lib/auth/session";
import { notFound } from "next/navigation";
import AssetManagerPage from "../AssetManagerPage";
import { AM_TABS, type AmTab } from "../tabs";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) {
  await requirePermission("dashboard.asset_manager");
  const { tab } = await params;
  const id = (tab?.[0] ?? "overview") as AmTab;
  if ((tab && tab.length > 1) || !AM_TABS.some((t) => t.id === id)) notFound();
  return <AssetManagerPage tab={id} />;
}
