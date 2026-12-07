import { requirePermission } from "@/lib/auth/session";
import { notFound } from "next/navigation";
import PortfolioPage, { PORTFOLIO_TABS, type PortfolioTab } from "../PortfolioPage";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) {
  await requirePermission("investments.read");
  const { tab } = await params;
  const id = (tab?.[0] ?? "sreo") as PortfolioTab;
  if ((tab && tab.length > 1) || !PORTFOLIO_TABS.some((t) => t.id === id)) notFound();
  return <PortfolioPage tab={id} />;
}
