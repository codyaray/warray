import { notFound } from "next/navigation";
import AccountantPage from "../AccountantPage";
import { ACCT_TABS, type AcctTab } from "../tabs";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) {
  const { tab } = await params;
  const id = (tab?.[0] ?? "overview") as AcctTab;
  if ((tab && tab.length > 1) || !ACCT_TABS.some((t) => t.id === id)) notFound();
  return <AccountantPage tab={id} />;
}
