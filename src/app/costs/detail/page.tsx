import { Chart } from "@/components/Chart";
import { Breadcrumb, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { costDetail } from "@/lib/metrics/costs";
import { getPeriod } from "@/lib/period-server";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");

export default async function CostDetail({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type = "" } = await searchParams;
  const scope = await getScope();
  const period = await getPeriod();
  const d = await costDetail(type, scope.ids, period);
  const total = d.byBuilding.reduce((s, r) => s + r.total, 0);
  return (
    <>
      <Breadcrumb items={[{ label: "Costs by type", href: "/costs" }, { label: type }]} />
      <div className="page-head"><h1>{type}</h1></div>
      <p className="sub">{period.label}. Every line with this cost type, by building, account and vendor.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <div className="tiles" style={{ marginTop: 8 }}>
        <Tile label="Total" value={usd(total)} note={`${d.lines.length ? "Largest 60 lines below" : "No lines in this period"}`} />
        <Tile label="Buildings" value={String(d.byBuilding.length)} />
        <Tile label="Accounts" value={String(d.byAccount.length)} note="Accounts the rules matched to this type" />
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="By month and how it was paid" desc="Escrow means the lender paid it from the escrow account.">
          <Chart data={d.byMonth} x="month" fmt="usd" stacked series={[{ key: "operating_cash", label: "Operating cash" }, { key: "escrow", label: "Escrow", color: 1 }, { key: "forte_card", label: "Forte card", color: 2 }, { key: "journal", label: "Journal entry", color: 3 }]} />
        </Card>
        <Card title="By building" desc="Click a building to see just its cost lines in Profit & loss.">
          <DataTable rows={d.byBuilding} rowHref={(r) => `/pnl?e=p:${r.property_id}&period=${period.id}`} columns={[
            { key: "name", label: "Building" }, { key: "total", label: "Total", numeric: true, format: usd }, { key: "lines", label: "Lines", numeric: true }]} />
        </Card>
        <Card title="By account" desc="Which ledger accounts the type draws on.">
          <DataTable rows={d.byAccount} columns={[{ key: "account", label: "Account" }, { key: "total", label: "Total", numeric: true, format: usd }, { key: "lines", label: "Lines", numeric: true }]} />
        </Card>
        <Card title="By vendor" desc="Journal entries have no vendor. Top 25.">
          <DataTable rows={d.byVendor} columns={[{ key: "vendor", label: "Vendor" }, { key: "total", label: "Total", numeric: true, format: usd }, { key: "lines", label: "Lines", numeric: true }]} />
        </Card>
        <Card title="Largest lines" desc="The 60 biggest postings, newest information first by size.">
          <DataTable rows={d.lines} columns={[
            { key: "post_date", label: "Date" }, { key: "property_name", label: "Building", format: (v: string | null) => v ?? "" }, { key: "vendor", label: "Vendor", format: (v: string | null) => v ?? "" },
            { key: "description", label: "Description", format: (v: string | null) => v ?? "" }, { key: "account", label: "Account" }, { key: "paid_via", label: "Paid via" },
            { key: "amount", label: "Amount", numeric: true, format: usd }]} />
        </Card>
      </div>
    </>
  );
}
