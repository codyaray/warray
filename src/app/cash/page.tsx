import { MissingAccounts } from "@/components/MissingAccounts";
import { requirePermission } from "@/lib/auth/session";
import { Chart } from "@/components/Chart";
import { Breadcrumb, Callout, Card, DataTable, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { cashByProperty, cashMovements, cashSeries, escrowHistory } from "@/lib/metrics/cashflow";
import { accountText } from "@/lib/metrics/accounts";
import { getPeriod } from "@/lib/period-server";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");
const months = (v: number | null) => (v === null ? "n/a" : `${v.toFixed(1)} mo`);

export default async function CashPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  await requirePermission("financials.read");
  const { e } = await searchParams;
  const scope = await getScope(e);
  const isEntity = !!e && !scope.isAll;
  const period = await getPeriod();
  const [rows, series, moves, escrow, escrowAccount] = await Promise.all([cashByProperty(scope.ids), cashSeries(scope.ids), cashMovements(scope.ids, period), escrowHistory(scope.ids), accountText("escrow", "the lender escrow account")]);
  const thisYear = String(new Date().getFullYear());
  const noRecentRelease = escrow.length > 0 && !escrow.some((r) => r.year >= String(Number(thisYear) - 1) && r.releases > 0);
  // Collapse the categories to six for the monthly chart; the table below keeps every one.
  const BUCKET: Record<string, string> = { Rent: "income", "Other income": "income", "Repairs & maintenance": "repairs", "Unit turns": "repairs", "Mortgage payment (interest, principal, escrow)": "debt", "Owner distributions": "dist", "Capital improvements": "capital", "Repaying the management company card": "capital", "Security deposits": "other_moves", "Transfers & other": "other_moves" };
  const monthly = new Map<string, Record<string, number | string>>();
  for (const r of moves.byMonth) {
    const row = monthly.get(r.month) ?? { month: r.month, income: 0, repairs: 0, costs: 0, debt: 0, dist: 0, capital: 0, other_moves: 0 };
    const k = BUCKET[r.category] ?? "costs";
    row[k] = (row[k] as number) + r.amt;
    monthly.set(r.month, row);
  }
  const movesByMonth = [...monthly.values()].map((r) => ({ ...r, net: ["income", "repairs", "costs", "debt", "dist", "capital", "other_moves"].reduce((s, k) => s + (r[k] as number), 0) }));
  const netMoves = moves.byCategory.reduce((s, r) => s + r.net, 0);
  const tot = rows.reduce((t, r) => ({
    units: t.units + r.units, operating: t.operating + r.operating, reserves: t.reserves + r.reserves, escrow: t.escrow + r.escrow,
    depCash: t.depCash + r.deposit_cash, depHeld: t.depHeld + r.deposit_held, need: t.need + r.monthly_need, required: t.required + r.reserve_required,
  }), { units: 0, operating: 0, reserves: 0, escrow: 0, depCash: 0, depHeld: 0, need: 0, required: 0 });
  // AppFolio keeps each building's required reserve as a setting, not as money in its own account, so the reserve is
  // measured against the cash on hand: what is left after setting the requirement aside (negative means short).
  const above = tot.operating + tot.reserves - tot.required;
  const cover = tot.need > 0 ? tot.operating / tot.need : null;
    const depGap = tot.depCash - tot.depHeld;

  const table = rows.map((r) => ({
    ...r, cover: r.monthly_need > 0 ? r.operating / r.monthly_need : null, reserves_per_unit: r.units ? r.reserves / r.units : 0, above: r.operating + r.reserves - r.reserve_required, dep_gap: r.deposit_cash - r.deposit_held,
  }));

  return (
    <>
      <Breadcrumb items={isEntity ? [{ label: "Cash & reserves", href: "/cash" }, { label: scope.label }] : [{ label: "Cash & reserves" }]} />
      <div className="page-head"><h1>Cash & reserves{isEntity ? ` · ${scope.label}` : ""}</h1></div>
      <p className="sub">How much cash there is, how much is set aside as reserves, and how long the cash lasts. Ledger balances at the last month-end posted, not bank statements.</p>
      <MissingAccounts needs={["operating_cash", "reserve_cash", "deposit_cash", "deposit_liability", "escrow", "rent_income", "interest", "principal", "capital_asset", "card_payable", "expense_groups"]} />

      <div className="tiles">
        <Tile href="#cash-why" label="Operating cash" value={usd(tot.operating)} note={`Covers ${months(cover)} of expenses and debt service (${usd(tot.need)} a month, last 12 months)`} status={cover === null ? undefined : cover >= 3 ? "good" : cover >= 1.5 ? "warning" : "serious"} />
        <Tile href="/cash?trace=cash#cash-total" label="Required reserve" value={usd(tot.required)} note={tot.required > 0 ? `${usd(tot.units ? tot.required / tot.units : 0)} per unit, set in AppFolio. Held in a reserve account: ${usd(tot.reserves)}` : "No reserve is set in AppFolio for these buildings"}
          status={tot.required > 0 ? (above >= 0 ? "good" : "serious") : undefined} />
        <Tile href="#cash-escrow" label="Lender escrow held" value={usd(tot.escrow)} note={noRecentRelease ? "Ledger total. No tax or insurance release recorded since last year, so likely overstated" : "Ledger total of tax and insurance money the lender holds; not spendable"} />
        <Tile href="/cash?trace=cash#cash-total" label={above >= 0 ? "Cash above the reserve" : "Short of the reserve"} value={usd(Math.abs(above))} note="Operating plus reserve cash, less the required reserve" status={above >= 0 ? "good" : "serious"} />
        <Tile href="/cash?trace=cash#cash-total" label="Deposit cash − deposits held" value={usd(depGap)} status={Math.abs(depGap) < 1 ? "good" : depGap < 0 ? "serious" : "warning"} note={`Cash ${usd(tot.depCash)} vs liability ${usd(tot.depHeld)}`} />
      </div>

      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="Operating cash vs reserves vs lender escrow" desc="Month-end balances. The dashed line is the reserve AppFolio requires today; escrow is held by the lender.">
          <Chart data={series} x="month" fmt="usd" refLines={tot.required > 0 ? [{ y: tot.required, label: "Required reserve" }] : undefined} series={[{ key: "operating", label: "Operating cash", kind: "line" }, { key: "reserves", label: "Reserves cash", kind: "line", color: 1 }, { key: "escrow", label: "Lender escrow", kind: "line", color: 2 }]} />
        </Card>
        <Card title={isEntity ? "This building" : "Building by building"} desc={isEntity ? "Balances at the last month-end." : "Click a building to see its cash on its own. Months of cover = operating cash ÷ average monthly operating expenses and debt service."}>
          <DataTable rows={[...table, { id: "total", name: isEntity ? "This building" : "All selected buildings", units: tot.units, operating: tot.operating, cover, reserves: tot.reserves, reserve_required: tot.required, above, escrow: tot.escrow, dep_gap: depGap, rowid: "cash-total" }]}
            rowId={(r) => r.rowid as string | undefined} rowHref={isEntity ? undefined : (r) => (r.id === "total" ? null : `/cash?e=${r.id}`)} columns={[
            { key: "name", label: "Building" }, { key: "units", label: "Units", numeric: true },
            { key: "operating", label: "Operating cash", numeric: true, format: usd }, { key: "cover", label: "Cover", numeric: true, format: months },
            { key: "reserve_required", label: "Required reserve", numeric: true, format: usd }, { key: "above", label: "Above / (short of) reserve", numeric: true, format: usd }, { key: "reserves", label: "Reserve account", numeric: true, format: usd }, { key: "escrow", label: "Escrow", numeric: true, format: usd },
            { key: "dep_gap", label: "Deposit cash − held", numeric: true, format: usd }]} />
        </Card>
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card id="cash-why" title={`Why the operating cash moved · ${period.label}`} desc="Every dollar in and out of the operating account in the period, by what it paid for. Change the period in the top bar.">
          <Chart drill={`/drill/cash-moves?${isEntity ? `e=${encodeURIComponent(e!)}&` : ""}x={x}`} data={movesByMonth} x="month" fmt="usd" stacked series={[
            { key: "income", label: "Rent & other income" }, { key: "repairs", label: "Repairs & unit turns", color: 1 }, { key: "costs", label: "Other operating costs", color: 2 },
            { key: "debt", label: "Mortgage payment", color: 3 }, { key: "dist", label: "Owner distributions", color: 4 }, { key: "capital", label: "Capital & management card repayments", color: 6 }, { key: "other_moves", label: "Deposits & other", color: 5 }]} />
        </Card>
        <Card title="In and out by category" desc={`Net change in operating cash over the period: ${usd(netMoves)}.`}>
          <DataTable rows={[...moves.byCategory, { category: "Net change", cash_in: moves.byCategory.reduce((s, r) => s + r.cash_in, 0), cash_out: moves.byCategory.reduce((s, r) => s + r.cash_out, 0), net: netMoves, txns: 0, rowid: "net-total" }]}
            rowId={(r) => r.rowid as string | undefined} columns={[
            { key: "category", label: "What it paid for" }, { key: "cash_in", label: "Cash in", numeric: true, format: usd }, { key: "cash_out", label: "Cash out", numeric: true, format: usd },
            { key: "net", label: "Net", numeric: true, format: usd }, { key: "txns", label: "Transactions", numeric: true, format: (v: number) => (v ? String(v) : "") }]} />
        </Card>
        <Card title="Biggest movements" desc="The 40 largest transactions in the period, in or out. Search by vendor or description.">
          <DataTable rows={moves.big} columns={[
            { key: "post_date", label: "Date" }, { key: "property_name", label: "Building", format: (v: string | null) => v ?? "" }, { key: "party", label: "Paid to / from", format: (v: string | null) => v ?? "" },
            { key: "description", label: "Description", format: (v: string | null) => v ?? "" }, { key: "category", label: "Category" }, { key: "amount", label: "Amount", numeric: true, format: usd }]} />
        </Card>
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card id="cash-escrow" title="Where the lender escrow comes from" desc={`The escrow figure is the running total of ${escrowAccount}: each mortgage payment adds its escrow share, and a release is recorded only if someone books the lender paying tax or insurance. It is not a lender statement.`}>
          <DataTable plain rows={escrow} columns={[
            { key: "year", label: "Year" }, { key: "deposits", label: "Paid in", numeric: true, format: usd }, { key: "releases", label: "Released", numeric: true, format: usd },
            { key: "balance", label: "Balance at year-end", numeric: true, format: usd }, { key: "last_release", label: "Last release", format: (v: string | null) => v ?? "none" }]} />
        </Card>
      </div>
      {noRecentRelease && <Callout><b>This balance is probably too high.</b> Money has gone into escrow every month, but no release has been recorded since last year. The lender normally pays the property tax and insurance out of escrow, and when the books do not record that payment the balance only grows. Compare it with the lender&apos;s escrow statement; if the statement shows less, the difference is tax or insurance the lender paid that has not been booked. Property tax and insurance expense may also be understated for the same reason.</Callout>}
      <Callout><b>Read the building rows with care.</b> The properties share cash: bills are often paid from one building&apos;s account for another, so a building can show negative operating cash while the total is healthy. Use the total for how much cash there is, and the building rows to see where it sits on the books. The required reserve is the amount AppFolio has set on each property; the books do not hold it in a separate account unless a Reserves Cash balance appears.</Callout>
    </>
  );
}
