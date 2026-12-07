import { requirePermission } from "@/lib/auth/session";
import { notFound } from "next/navigation";
import PropertyManagerPage from "../PropertyManagerPage";
import { PM_TABS, type PmTab } from "../tabs";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) {
  await requirePermission("dashboard.property_manager");
  const { tab } = await params;
  const id = (tab?.[0] ?? "overview") as PmTab;
  if ((tab && tab.length > 1) || !PM_TABS.some((t) => t.id === id)) notFound();
  return <PropertyManagerPage tab={id} />;
}
