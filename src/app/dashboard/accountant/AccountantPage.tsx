import { MissingAccounts } from "@/components/MissingAccounts";
import { Chart } from "@/components/Chart";
import { Tabs } from "@/components/Tabs";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { accountantData } from "@/lib/metrics/accountant";
import { getPeriod } from "@/lib/period-server";
import { getScope } from "@/lib/scope";
import { ACCT_BASE, ACCT_TABS, type AcctTab } from "./tabs";

export default async function AccountantPage({ tab }: { tab: AcctTab }) {
  const scope = await getScope();
  const [d, period] = await Promise.all([accountantData(scope.ids), getPeriod()]);
  const [fromM, toM] = [period.from.slice(0, 7), period.to.slice(0, 7)];
  const per = period.id === "t12" ? "last 12 mo" : period.id === "t3" ? "last 3 mo" : period.label;
  const asOf = period.id === "t12" ? "" : `, end of ${period.label.split(" – ").pop()}`;
  // Month-end balances are read at the end of the chosen period; the series is monthly, so the last month before the period's end.
  const last = (rows: { [k: string]: string | number | null }[], key: string) => {
    const r = rows.filter((x) => (x.month as string) < toM);
    return r.length ? (r[r.length - 1][key] as number | null) : null;
  };
  const bal = d.integrity.debit - d.integrity.credit;
  const cashNow = last(d.cash, "operating");
  const depLiab = last(d.deposits, "held_liability");
  const depCash = last(d.deposits, "deposit_cash");
  const depGap = depLiab !== null && depCash !== null ? depCash - depLiab : null;
  const apTotal = d.apAging.reduce((s, r) => s + r.amount, 0);
  const apLate = d.apAging.filter((r) => /late/.test(r.bucket)).reduce((s, r) => s + r.amount, 0);
  const arTotal = d.arAging.reduce((s, r) => s + r.amount, 0);
  const t12 = (key: string) => d.equity.filter((r) => (r.month as string) >= fromM && (r.month as string) < toM).reduce((s, r) => s + ((r[key] as number) ?? 0), 0);

  const tBal = <Tile href="/ledger" label="Ledger balanced (debits − credits)" value={fmt(bal, "usd")} status={Math.abs(bal) >= 0.01 ? "critical" : d.integrity.unbalanced_txns === 0 ? "good" : "warning"}
    note={`${fmt(d.integrity.lines, "num")} lines, ${fmt(d.integrity.txns, "num")} transactions. ${d.integrity.unbalanced_txns} do not net to zero inside this selection, likely because they are split with properties outside it`} />;
  const tCash = <Tile href="/cash" label="Operating cash (GL)" value={fmt(cashNow, "usd")} note={`Ledger balance, not a bank statement${asOf}`} />;
  const tDep = <Tile href="/cash" label="Deposit cash − deposits held" value={fmt(depGap, "usd")} status={depGap === null ? undefined : Math.abs(depGap) < 1 ? "good" : depGap < 0 ? "serious" : "warning"}
    note={`Cash ${fmt(depCash, "usd")} vs liability ${fmt(depLiab, "usd")}. Should be zero or positive`} />;
  const tAp = <Tile href="/dashboard/accountant/payables" label="Unpaid bills" value={fmt(apTotal, "usd")} note={`${fmt(apLate, "usd")} past due`} status={apLate > 0 ? "warning" : "good"} />;
  const tAr = <Tile href="/ledger" label="Tenant receivables (aged)" value={fmt(arTotal, "usd")} note="Open balances, AppFolio aging snapshot" />;
  const tDist = <Tile href="/cash-flow" label={`Owner distributions, ${per}`} value={fmt(t12("distributions"), "usd")} note={`Contributions ${fmt(t12("contributions"), "usd")}`} />;

  const cCash = (
    <Card href="/cash" hrefLabel="Cash & reserves" title="Cash on hand (GL month-end)" desc="Operating and reserves accounts.">
      <Chart data={d.cash} x="month" fmt="usd" series={[{ key: "operating", label: "Operating cash", kind: "line" }, { key: "reserves", label: "Reserves cash", kind: "line" }]} />
    </Card>
  );
  const cDep = (
    <Card title="Security deposits: cash vs liability" desc="The two lines should track each other. A gap means deposit money was spent or mis-posted.">
      <Chart data={d.deposits} x="month" fmt="usd" series={[{ key: "deposit_cash", label: "Deposit cash", kind: "line" }, { key: "held_liability", label: "Deposits held (liability)", kind: "line", color: 1 }]} />
    </Card>
  );
  const cRcpt = (
    <Card title="Rent receipts by payment method" desc="Credits to Rent Income, by transaction type.">
      <Chart drill="/drill/receipts?x={x}" data={d.receipts} x="month" fmt="usd" stacked series={[{ key: "card", label: "Card" }, { key: "ach", label: "eCheck / ACH" }, { key: "check_cash", label: "Check / cash" }, { key: "other", label: "Other" }]} />
    </Card>
  );

  const panels = {
    overview: (
      <>
        <div className="tiles">{tBal}{tCash}{tDep}{tAp}{tAr}{tDist}</div>
        <div className="cards" style={{ marginTop: 8 }}>{cCash}{cDep}</div>
        <p className="more">More on the other tabs: payables detail, receipts and receivables, and owners&apos; capital.</p>
      </>
    ),
    cash: (
      <>
        <div className="tiles">{tCash}{tDep}</div>
        <div className="cards" style={{ marginTop: 8 }}>{cCash}{cDep}</div>
        <Callout><b>Reading note.</b> Balances are rebuilt from general-ledger lines, so they reflect posting dates, not bank clearing. A bank reconciliation needs bank statement data, which AppFolio&apos;s reports do not include.</Callout>
      </>
    ),
    payables: (
      <>
        <div className="tiles">{tAp}</div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Payables aging" desc="Unpaid bills by days past due date.">
            <Chart drill="/drill/unpaid-bills?x={x}" data={d.apAging} x="bucket" xKind="text" fmt="usd" series={[{ key: "amount", label: "Unpaid", kind: "bar" }]} />
          </Card>
          <Card title="Bills entered, paid vs still unpaid" desc="By bill date. Click a bar to see the bills behind it.">
            <Chart data={d.billsMonthly.map((r) => ({ ...r, paid_part: (r.billed as number) - (r.still_unpaid as number) }))} x="month" fmt="usd" stacked drill="/bills?month={x}" series={[{ key: "paid_part", label: "Paid" }, { key: "still_unpaid", label: "Unpaid", color: 3 }]} />
          </Card>
          <Card title="Oldest unpaid bills" desc="Vendor and amount; no tenant data.">
            <DataTable rows={d.unpaidBills} columns={[
              { key: "payee_name", label: "Payee" }, { key: "account_name", label: "Account" }, { key: "due_date", label: "Due" },
              { key: "approval_status", label: "Approval" }, { key: "unpaid", label: "Unpaid", numeric: true, format: (v: number) => fmt(v, "usd") }]} />
          </Card>
        </div>
      </>
    ),
    receivables: (
      <>
        <div className="tiles">{tAr}</div>
        <div className="cards" style={{ marginTop: 8 }}>
          {cRcpt}
          <Card title="Receivables aging" desc="Open tenant balances by age.">
            <Chart drill="/drill/receivables?x={x}" data={d.arAging} x="bucket" xKind="text" fmt="usd" series={[{ key: "amount", label: "Receivable", kind: "bar", color: 1 }]} />
          </Card>
        </div>
      </>
    ),
    capital: (
      <>
        <div className="tiles">{tDist}</div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Owner distributions and contributions" desc="Capital accounts, by month.">
            <Chart drill="/drill/owner-equity?x={x}" data={d.equity} x="month" fmt="usd" series={[{ key: "contributions", label: "Contributions", kind: "bar" }, { key: "distributions", label: "Distributions", kind: "bar", color: 1 }]} />
          </Card>
        </div>
      </>
    ),
  } satisfies Record<AcctTab, React.ReactNode>;

  return (
    <>
      <div className="page-head"><h1>Accountant</h1></div>
      <p className="sub">Are the books right and the cash where it should be? Cash-basis ledger from AppFolio.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <MissingAccounts needs={["rent_income", "operating_cash", "reserve_cash", "deposit_cash", "deposit_liability"]} />
      <Tabs basePath={ACCT_BASE} initialTab={tab} key={tab} tabs={ACCT_TABS.map((x) => ({ id: x.id, label: x.label, content: panels[x.id] }))} />
    </>
  );
}
