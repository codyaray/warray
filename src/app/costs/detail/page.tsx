import { MissingAccounts } from "@/components/MissingAccounts";
import { requirePermission } from "@/lib/auth/session";
import { Chart } from "@/components/Chart";
import { Breadcrumb, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { jobTypeLabel } from "@/lib/job-types";
import { costDetail } from "@/lib/metrics/costs";
import { getPeriod } from "@/lib/period-server";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");

type SP = { type?: string; class?: string; job?: string; e?: string; period?: string };

export default async function CostDetail({ searchParams }: { searchParams: Promise<SP> }) {
  await requirePermission("financials.read");
  const sp = await searchParams;
  const type = sp.type ?? "";
  const opexOnly = sp.class === "opex"; // arrived from the P&L: count only what the P&L counts
  const scope = await getScope(sp.e);
  const period = await getPeriod(sp.period);
  const d = await costDetail(type, scope.ids, period, { opexOnly, jobType: sp.job ?? null });
  const pnl = `/pnl?${new URLSearchParams({ view: "cost", period: period.id, ...(sp.e ? { e: sp.e } : {}) }).toString()}`;
  const heading = sp.job ? `${type} · ${jobTypeLabel(sp.job)}` : type;
  const total = d.byBuilding.reduce((s, r) => s + r.total, 0);
  return (
    <>
      <Breadcrumb items={[opexOnly ? { label: "P&L", href: pnl } : { label: "Costs by type", href: "/costs" }, { label: heading }]} />
      <div className="page-head"><h1>{heading}</h1></div>
      <p className="sub">{period.label}. {opexOnly ? "Operating-expense lines" : "Every line"} with this cost type{sp.job ? " and job type" : ""}, by building, account, vendor and job.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <MissingAccounts needs={["operating_cash", "escrow", "card_payable", "interest", "principal", "expense_groups"]} />
      <div className="tiles" style={{ marginTop: 8 }}>
        <Tile label="Total" value={usd(total)} note={`${d.lines.length ? "Largest 60 lines below" : "No lines in this period"}`} />
        <Tile label="Buildings" value={String(d.byBuilding.length)} />
        <Tile label="Accounts" value={String(d.byAccount.length)} note="Accounts the rules matched to this type" />
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="By month and how it was paid" desc="Escrow means the lender paid it from the escrow account.">
          <Chart drill={`/costs/detail?${new URLSearchParams({ type, ...(sp.class ? { class: sp.class } : {}), ...(sp.job ? { job: sp.job } : {}), ...(sp.e ? { e: sp.e } : {}) }).toString()}&period=m:{x}`} data={d.byMonth} x="month" fmt="usd" stacked series={[{ key: "operating_cash", label: "Operating cash" }, { key: "escrow", label: "Escrow", color: 1 }, { key: "mgmt_card", label: "Management card", color: 2 }, { key: "journal", label: "Journal entry", color: 3 }]} />
        </Card>
        <Card title="By building" desc="Click a building to see just its cost lines in Profit & loss.">
          <DataTable rows={d.byBuilding} rowHref={(r) => `/pnl?e=p:${r.property_id}&period=${period.id}`} columns={[
            { key: "name", label: "Building" }, { key: "total", label: "Total", numeric: true, format: usd }, { key: "lines", label: "Lines", numeric: true }]} />
        </Card>
        <Card title="By account" desc="Which ledger accounts the type draws on.">
          <DataTable rows={d.byAccount} columns={[{ key: "account", label: "Account" }, { key: "total", label: "Total", numeric: true, format: usd }, { key: "lines", label: "Lines", numeric: true }]} />
        </Card>
        <Card title="By job" desc="The work order, unit turn or cluster of bills each payment was for. Journal entries and card charges have no bill, so no job.">
          <DataTable rows={d.byJob.map((r) => ({ ...r, title: r.job_title ?? "No job" }))} rowHref={(r) => (r.job_key ? `/jobs/detail?key=${encodeURIComponent(String(r.job_key))}` : null)} columns={[
            { key: "title", label: "Job" }, { key: "job_type", label: "Job type", format: jobTypeLabel }, { key: "total", label: "Total", numeric: true, format: usd }, { key: "lines", label: "Lines", numeric: true }]} />
        </Card>
        <Card title="By vendor" desc="Journal entries have no vendor. Top 25.">
          <DataTable rows={d.byVendor} columns={[{ key: "vendor", label: "Vendor" }, { key: "total", label: "Total", numeric: true, format: usd }, { key: "lines", label: "Lines", numeric: true }]} />
        </Card>
        <Card title="Largest lines" desc="The 60 biggest postings, newest information first by size.">
          <DataTable rows={d.lines} columns={[
            { key: "post_date", label: "Date" }, { key: "property_name", label: "Building", format: (v: string | null) => v ?? "" }, { key: "vendor", label: "Vendor", format: (v: string | null) => v ?? "" },
            { key: "description", label: "Description", format: (v: string | null) => v ?? "" }, { key: "account", label: "Account" }, { key: "paid_via", label: "Paid via" }, { key: "job_title", label: "Job", format: (v: string | null) => v ?? "" },
            { key: "amount", label: "Amount", numeric: true, format: usd }]} />
        </Card>
      </div>
    </>
  );
}
