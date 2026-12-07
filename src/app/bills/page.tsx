import { requirePermission } from "@/lib/auth/session";
import Link from "next/link";
import { Breadcrumb, Callout, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt, monthLabel } from "@/lib/format";
import { billsForMonth } from "@/lib/metrics/bills";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");

// Where a bar in "Bills entered, paid vs still unpaid" lands: the bill lines behind that month, unpaid ones first.
export default async function BillsPage({ searchParams }: { searchParams: Promise<{ month?: string; show?: string }> }) {
  await requirePermission("financials.read");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : new Date().toISOString().slice(0, 7);
  const onlyUnpaid = sp.show !== "all";
  const scope = await getScope();
  const rows = await billsForMonth(month, scope.ids);
  const paid = rows.reduce((s, r) => s + r.paid, 0);
  const unpaid = rows.reduce((s, r) => s + r.unpaid, 0);
  const open = rows.filter((r) => r.unpaid > 0);
  const shown = onlyUnpaid ? open : rows;
  const href = (show: string) => `/bills?month=${month}&show=${show}`;
  return (
    <>
      <Breadcrumb items={[{ label: "Accountant", href: "/dashboard/accountant" }, { label: `Bills · ${monthLabel(`${month}-01`)}` }]} />
      <div className="page-head"><h1>Bills entered in {monthLabel(`${month}-01`)}</h1></div>
      <p className="sub">Each bill line by its bill date, with what has been paid and what is still owed. Vendors only: no tenant data.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <div className="tiles" style={{ marginTop: 8 }}>
        <Tile label="Billed" value={usd(paid + unpaid)} note={`${rows.length} bill lines`} />
        <Tile label="Paid" value={usd(paid)} note={`${rows.length - open.length} lines fully paid`} />
        <Tile label="Still unpaid" value={usd(unpaid)} note={`${open.length} bill lines`} status={unpaid > 0 ? "warning" : "good"} />
      </div>
      <div className="seg no-print" style={{ marginTop: 8 }}>
        <Link href={href("unpaid")} aria-current={onlyUnpaid}>Still unpaid ({open.length})</Link>
        <Link href={href("all")} aria-current={!onlyUnpaid}>All bills ({rows.length})</Link>
      </div>
      <DataTable rows={shown} itemLabel="bills" columns={[
        { key: "property_name", label: "Building", format: (v: string | null) => v ?? "" }, { key: "payee_name", label: "Vendor" }, { key: "account_name", label: "Account" },
        { key: "bill_date", label: "Billed" }, { key: "due_date", label: "Due" }, { key: "approval_status", label: "Approval" },
        { key: "paid", label: "Paid", numeric: true, format: usd }, { key: "unpaid", label: "Unpaid", numeric: true, format: usd },
        { key: "days_overdue", label: "Days past due", numeric: true, format: (v: number | null) => (v === null ? "" : v > 0 ? String(v) : "not yet due") }]} />
      {unpaid > 0 && <Callout><b>Why it is unpaid.</b> A bill stays unpaid until a payment is recorded against it in AppFolio. Check the approval status first: a bill that is not yet approved will not be paid, and one past its due date may be waiting on funds in that building&apos;s operating account.</Callout>}
    </>
  );
}
