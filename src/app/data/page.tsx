import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { coverageData } from "@/lib/metrics/coverage";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

export default async function DataPage() {
  const scope = await getScope();
  const d = await coverageData(scope.ids);
  const gl = d.datasets.find((x) => x.dataset === "General-ledger lines");
  return (
    <>
      <div className="page-head"><h1>Data coverage</h1></div>
      <p className="sub">What is stored, and how far back each dataset goes. Warray property group only; nothing from the rest of Forte&apos;s portfolio is kept.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <div className="tiles" style={{ marginTop: 8 }}>
        <Tile href="/dashboard/accountant" label="Ledger lines since Jan 2025" value={fmt(gl?.since_2025, "num")} note={`of ${fmt(gl?.total, "num")} in total, back to ${gl?.first_date}`} />
        <Tile label="Source rows stored" value={fmt(d.system.bronze_rows, "num")} note="Raw AppFolio rows, all reports" />
        <Tile label="Database size" value={d.system.db_size} note="Local database" />
        <Tile label="Last successful sync" value={d.system.last_ok?.slice(0, 10) ?? "never"} note={`${d.system.runs} successful calls`} />
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="Datasets" desc="Counts of records, with how many fall on or after 2025-01-01.">
          <DataTable rows={d.datasets} columns={[
            { key: "dataset", label: "Dataset" }, { key: "total", label: "Total", numeric: true, format: (v: number) => fmt(v, "num") },
            { key: "since_2025", label: "Since 2025", numeric: true, format: (v: number) => fmt(v, "num") },
            { key: "first_date", label: "From", format: (v: string | null) => v?.slice(0, 10) ?? "" }, { key: "last_date", label: "To", format: (v: string | null) => v?.slice(0, 10) ?? "" },
            { key: "note", label: "Note" }]} />
        </Card>
        <Card title="Records per year" desc="Ledger lines, work orders and bill lines.">
          <DataTable rows={d.byYear} columns={[
            { key: "year", label: "Year" }, { key: "gl_lines", label: "Ledger lines", numeric: true, format: (v: number) => fmt(v, "num") },
            { key: "work_orders", label: "Work orders", numeric: true, format: (v: number) => fmt(v, "num") }, { key: "bills", label: "Bill lines", numeric: true, format: (v: number) => fmt(v, "num") }]} />
        </Card>
      </div>
      <Callout><b>What is not here.</b> Lead and application history before about October 2026, market-rent history, loan balances and payments, bank statements, and any property outside the Warray group. The chart of accounts is the one Forte-wide item stored (account names only, no people or property data).</Callout>
    </>
  );
}
