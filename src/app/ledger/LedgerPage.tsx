import { MissingAccounts } from "@/components/MissingAccounts";
import { Chart } from "@/components/Chart";
import { Tabs } from "@/components/Tabs";
import { UnitPicker } from "@/components/UnitPicker";
import { Callout, Card, DataTable, ScopeNote } from "@/components/ui";
import { fmt, monthLabel } from "@/lib/format";
import { accountText } from "@/lib/metrics/accounts";
import { ledgerData } from "@/lib/metrics/ledger";
import { getScope } from "@/lib/scope";

export const LEDGER_BASE = "/ledger";
export const LEDGER_TABS = [
  { id: "portfolio", label: "Portfolio roll-up" },
  { id: "unit", label: "One unit's ledger" },
] as const;
export type LedgerTab = (typeof LEDGER_TABS)[number]["id"];

export default async function LedgerPage({ tab, unit }: { tab: LedgerTab; unit: string | null }) {
  const scope = await getScope();
  const [d, rentAccount] = await Promise.all([ledgerData(unit, scope.ids), accountText("rent_income", "the rent income account")]);
  const usd = (v: number) => fmt(v, "usd");
  // The unit's table shows only months with a charge or payment; accounts that have gone quiet are summarised.
  const activeRows = d.rows.filter((r) => r.active);
  const quiet = d.rows.filter((r) => !r.active);
  const leftovers = [...new Set(quiet.map((r) => r.ledger as number))].map((t) => {
    const mine = quiet.filter((r) => r.ledger === t);
    const latest = mine[0], oldest = mine[mine.length - 1];
    return { tenancy: t, since: monthLabel(String(oldest.month)), months: mine.length, ending: latest.ending as number };
  }).filter((r) => Math.abs(r.ending) >= 0.5);
  const maxDiff = d.recon.length ? Math.max(...d.recon.map((r) => Math.abs(r.difference as number))) : 0;

  const panels = {
    portfolio: (
      <>
        <div className="cards">
          <Card title="Where each month's payments went" desc="Payments applied to older unpaid balances, to that month's own rent, or held as prepayment.">
            <Chart drill="/drill/ledger-payments?x={x}" data={d.rollup} x="month" fmt="usd" stacked series={[{ key: "paid_to_current", label: "To this month's rent" }, { key: "arrears_collected", label: "To older balances" }, { key: "prepaid_added", label: "Prepaid" }]} />
          </Card>
          <Card title="Scheduled rent vs paid by month-end vs paid to date" desc="Each month's scheduled rent, and how much of it is paid by month-end and by today.">
            <Chart data={d.rollup} x="month" fmt="usd" series={[{ key: "scheduled", label: "Scheduled", kind: "line" }, { key: "collected_by_month_end", label: "Paid by month-end", kind: "line", color: 1 }, { key: "collected_to_date", label: "Paid to date", kind: "line", color: 2 }]} />
          </Card>
          <Card title="Check: ledger payments vs general-ledger rent receipts" desc={`The two sources should agree each month. Largest difference in the last 12 months: ${fmt(maxDiff, "usd")}.`}>
            <DataTable rows={[...d.recon].reverse()} columns={[
              { key: "month", label: "Month", format: (v: string) => monthLabel(v) }, { key: "ledger_paid", label: "Ledger payments", numeric: true, format: usd },
              { key: "gl_rent", label: "GL rent receipts", numeric: true, format: usd }, { key: "difference", label: "Difference", numeric: true, format: usd }]} />
          </Card>
          <Card title="Check: unpaid rent now vs AppFolio's receivables aging" desc="Current-tenant unpaid rent from this ledger (latest month, still open) against AppFolio's aged receivables snapshot.">
            <DataTable rows={[{ a: "This ledger, current tenants", v: d.ar.ledger_current }, { a: "AppFolio aged receivables", v: d.ar.ar_total }, { a: "Difference", v: d.ar.ledger_current - d.ar.ar_total }]}
              columns={[{ key: "a", label: "" }, { key: "v", label: "Amount", numeric: true, format: usd }]} />
          </Card>
        </div>
        <Callout><b>Method.</b> Scheduled rent is rent charged ({rentAccount}) in the month. A payment first clears the oldest unpaid balance, then the current month&apos;s charge; any excess is prepaid. Allocation is computed from monthly totals, so it can differ from AppFolio&apos;s own application of an individual payment to an individual charge.</Callout>
      </>
    ),
    unit: (
      <>
        <UnitPicker units={d.units.map((u) => ({ id: u.key, name: u.label }))} selected={unit} />
        {unit ? (
          <>
            <Card title={unit.replace("|", " · ")} desc="Newest month first. Each tenancy is one tenant's account on the unit (Tenancy 1 is the earliest). Only months with a charge or a payment are listed; balances left on former tenants' accounts are below.">
              <DataTable rows={activeRows} columns={[
                { key: "month", label: "Month", format: (v: string) => monthLabel(v) }, { key: "ledger", label: "Tenancy", numeric: true },
                { key: "opening", label: "Opening", numeric: true, format: usd }, { key: "charges", label: "Scheduled", numeric: true, format: usd },
                { key: "paid", label: "Paid", numeric: true, format: usd }, { key: "to_prior", label: "→ older", numeric: true, format: usd },
                { key: "to_current", label: "→ this month", numeric: true, format: usd }, { key: "prepaid", label: "→ prepaid", numeric: true, format: usd },
                { key: "ending", label: "Ending", numeric: true, format: usd }]} />
            </Card>
            {leftovers.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <Card title="Balances left on former tenants' accounts" desc="No charges or payments since they moved out. A positive amount is rent they never paid; a negative amount is credit they never got back.">
                  <DataTable plain rows={leftovers} columns={[
                    { key: "tenancy", label: "Tenancy", numeric: true }, { key: "since", label: "Quiet since" }, { key: "months", label: "Months quiet", numeric: true }, { key: "ending", label: "Balance", numeric: true, format: usd }]} />
                </Card>
              </div>
            )}
          </>
        ) : (
          <p className="more">Search for a unit above to see its month-by-month ledger.</p>
        )}
      </>
    ),
  } satisfies Record<LedgerTab, React.ReactNode>;

  return (
    <>
      <div className="page-head"><h1>Rent ledger</h1></div>
      <p className="sub">Rent scheduled each month and how payments were allocated to it, oldest balance first. Units only: no tenant names.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <MissingAccounts needs={["rent_income"]} />
      <Tabs basePath={LEDGER_BASE} initialTab={tab} key={tab} tabs={LEDGER_TABS.map((x) => ({ id: x.id, label: x.label, content: panels[x.id] }))} />
    </>
  );
}
