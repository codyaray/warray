import { requirePermission } from "@/lib/auth/session";
import { notFound } from "next/navigation";
import LedgerPage, { LEDGER_TABS, type LedgerTab } from "../LedgerPage";

export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ tab?: string[] }>; searchParams: Promise<{ unit?: string }> }) {
  await requirePermission("rent.read");
  const { tab } = await params;
  const { unit } = await searchParams;
  const id = (tab?.[0] ?? "portfolio") as LedgerTab;
  if ((tab && tab.length > 1) || !LEDGER_TABS.some((t) => t.id === id)) notFound();
  return <LedgerPage tab={id} unit={unit ?? null} />;
}
