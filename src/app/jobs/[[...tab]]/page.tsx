import { requirePermission } from "@/lib/auth/session";
import { notFound } from "next/navigation";
import JobsPage, { JOB_TABS, type JobTab } from "../JobsPage";

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) {
  await requirePermission("maintenance.read");
  const { tab } = await params;
  const id = (tab?.[0] ?? "overview") as JobTab;
  if ((tab && tab.length > 1) || !JOB_TABS.some((t) => t.id === id)) notFound();
  return <JobsPage tab={id} />;
}
