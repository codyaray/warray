import Link from "next/link";
import { Chart } from "@/components/Chart";
import { Tabs } from "@/components/Tabs";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { BENCH } from "@/lib/benchmarks";
import { fmt } from "@/lib/format";
import { ahsapScreen, entityRollups, portfolioData, refiScreen } from "@/lib/metrics/portfolio";
import { getScope } from "@/lib/scope";

export const PORTFOLIO_BASE = "/portfolio";
export const PORTFOLIO_TABS = [
  { id: "sreo", label: "Schedule of real estate owned" },
  { id: "returns", label: "Value & returns" },
  { id: "debt", label: "Debt & refinancing" },
  { id: "tax", label: "Tax programs" },
] as const;
export type PortfolioTab = (typeof PORTFOLIO_TABS)[number]["id"];

const usd = (v: number | null) => (v === null ? "—" : fmt(v, "usd"));
const pctf = (v: number | null) => (v === null ? "—" : fmt(v, "pct"));
const dash = (v: string | null) => v?.slice(0, 10) ?? "—";

export default async function PortfolioPage({ tab }: { tab: PortfolioTab }) {
  const scope = await getScope();
  const { props, settings } = await portfolioData(scope.ids);
  const entities = entityRollups(props);
  const refi = refiScreen(entities, settings);
  const ahsap = ahsapScreen(props);
  const sum = (f: (p: (typeof props)[number]) => number | null) => props.reduce((s, p) => s + (f(p) ?? 0), 0);
  const missingInputs = props.filter((p) => p.loan_balance === null || p.purchase_price === null).length;
  const valueMid = sum((p) => p.value_mid), valueLow = sum((p) => p.value_low), valueHigh = sum((p) => p.value_high);
  const debt = entities.reduce((t, e) => t + (e.loan_balance ?? 0), 0);
  const debtKnown = entities.every((e) => e.loan_balance !== null || e.lender === null);
  const impliedDebt = entities.some((e) => e.balance_source === "implied from interest paid");
  const inputsNote = (
    <Callout><b>{missingInputs ? `${missingInputs} of ${props.length} buildings are missing a loan balance or purchase price.` : "Inputs entered for every building."}</b> Value is estimated from the last three months of income, annualised, less property tax not yet posted, at a {settings.cap_rate_low}–{settings.cap_rate_high}% cap rate (Chicago-area range, <Link href={BENCH.capRate.url}>source</Link>). Enter balances, purchase prices, appraisals and prepayment dates on the <Link href="/inputs">Inputs</Link> page to firm it up.</Callout>
  );

  const panels = {
    sreo: (
      <>
        <div className="tiles">
          <Tile href="/dashboard/property-manager/leases" label="Properties" value={fmt(props.length, "num")} note={`${fmt(sum((p) => p.units), "num")} units · ${fmt(sum((p) => p.occupied), "num")} occupied`} />
          <Tile label="Estimated value" value={usd(valueMid)} note={`Range ${usd(valueLow)} to ${usd(valueHigh)}`} href="/portfolio/returns" />
          <Tile label="Mortgage debt" value={debtKnown ? usd(debt) : "Not entered"} note={debtKnown ? `LTV ${pctf(valueMid ? (100 * debt) / valueMid : null)}${impliedDebt ? " · estimated from interest paid" : ""}` : "Enter loan balances to complete this schedule"} href="/inputs" />
          <Tile href="/cash-flow" label="Annual debt service" value={usd(sum((p) => p.debt_service))} note="Interest + principal, last 12 months" />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="By owner entity (where the loans sit)" desc="One loan can cover several buildings, so debt, coverage and loan-to-value are measured per entity. Balances marked 'implied' are interest paid over the last 12 months ÷ the loan rate; replace them on the Inputs page.">
            <div className="wide">
              <DataTable rows={entities} rowHref={() => "/inputs"} columns={[
                { key: "entity", label: "Entity" }, { key: "buildings", label: "Buildings", numeric: true }, { key: "units", label: "Units", numeric: true },
                { key: "lender", label: "Lender", format: (v: string | null) => v ?? "no loan" }, { key: "loan_balance", label: "Balance", numeric: true, format: usd }, { key: "balance_source", label: "Balance source", format: (v: string | null) => v ?? "—" },
                { key: "rate", label: "Rate", numeric: true, format: (v: number | null) => (v === null ? "—" : `${Number(v)}%`) }, { key: "maturity", label: "Matures", format: dash },
                { key: "debt_service", label: "Debt service", numeric: true, format: usd }, { key: "stab_noi", label: "Stabilised NOI", numeric: true, format: usd },
                { key: "dscr", label: "DSCR", numeric: true, format: (v: number | null) => (v === null ? "—" : `${v.toFixed(2)}x`) },
                { key: "value_mid", label: "Est. value", numeric: true, format: usd }, { key: "ltv", label: "LTV", numeric: true, format: pctf }]} />
            </div>
          </Card>
          <Card title="Schedule of real estate owned" desc="The format banks ask for. Estimates are marked; blanks need an input. Download for a lender or print this page.">
            <p className="no-print" style={{ margin: "0 0 6px" }}><a className="row-link" href="/portfolio/sreo.csv">Download CSV</a></p>
            <div className="wide">
              <DataTable rows={props.map((p) => ({
                ...p, address: `${p.street}, ${p.city}, ${p.state} ${p.zip}`, value_text: p.appraised_value ? usd(p.appraised_value) : p.stab_noi > 0 ? `${usd(p.value_low)} – ${usd(p.value_high)}` : "n/m (no positive NOI)",
              }))} rowHref={() => "/inputs"} columns={[
                { key: "address", label: "Property" }, { key: "entity", label: "Owner entity", format: (v: string | null) => v ?? "—" }, { key: "units", label: "Units", numeric: true },
                { key: "year_built", label: "Built", numeric: true, format: (v: number | null) => (v === null ? "—" : String(v)) },
                { key: "acquired_on", label: "Acquired", format: dash }, { key: "purchase_price", label: "Purchase price", numeric: true, format: usd },
                { key: "value_text", label: "Est. value" }, { key: "lender", label: "Lender", format: (v: string | null) => v ?? "—" },
                { key: "debt_service", label: "Debt service (shared)", numeric: true, format: usd },
                { key: "stab_noi", label: "Stabilised NOI", numeric: true, format: usd }, { key: "contributions", label: "Equity in", numeric: true, format: usd }]} />
            </div>
          </Card>
        </div>
        {inputsNote}
      </>
    ),
    returns: (
      <>
        <div className="tiles">
          <Tile href="/portfolio" label="Estimated value" value={usd(valueMid)} note={`${usd(valueLow)} to ${usd(valueHigh)}`} bench="capRate" />
          <Tile href="/portfolio/returns" label="Estimated equity" value={debtKnown ? usd(valueMid - debt) : "Needs loan balances"} note={impliedDebt ? "Debt estimated from interest paid" : undefined} />
          <Tile href="/dashboard/accountant/capital" label="Equity contributed" value={usd(sum((p) => p.contributions))} note={`Distributions to date ${usd(sum((p) => p.distributions))}`} />
          <Tile href="/cash-flow" label="Cash-on-cash, last 12 months" value={pctf(sum((p) => p.contributions) ? (100 * sum((p) => p.noi_t12 - p.debt_service)) / sum((p) => p.contributions) : null)} note="Cash flow after debt service ÷ equity contributed" />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Estimated value by building" desc="Stabilised NOI ÷ cap rate, low and high of the range (or your appraisal).">
            <Chart data={props.map((p) => ({ name: p.name, low: Math.round(p.value_low), high: Math.round(p.value_high) }))} x="name" xKind="text" fmt="usd" series={[{ key: "low", label: `At ${settings.cap_rate_high}% cap`, kind: "bar" }, { key: "high", label: `At ${settings.cap_rate_low}% cap`, kind: "bar", color: 1 }]} />
          </Card>
          <Card title="Return on equity and value by owner entity" desc="ROE = (stabilised NOI − interest) ÷ estimated equity. Equity multiple = (distributions to date + estimated equity) ÷ equity contributed. Cash-on-cash = last 12 months cash flow after debt service ÷ equity contributed. Debt is per entity because loans are shared.">
            <div className="wide">
              <DataTable rows={entities} rowHref={() => "/inputs"} columns={[
                { key: "entity", label: "Entity" }, { key: "contributions", label: "Equity in", numeric: true, format: usd }, { key: "distributions", label: "Distributions", numeric: true, format: usd },
                { key: "stab_noi", label: "Stabilised NOI", numeric: true, format: usd }, { key: "value_mid", label: "Est. value", numeric: true, format: usd },
                { key: "loan_balance", label: "Loan balance", numeric: true, format: usd }, { key: "equity", label: "Est. equity", numeric: true, format: usd },
                { key: "cash_on_cash", label: "Cash-on-cash", numeric: true, format: pctf }, { key: "roe", label: "ROE (est.)", numeric: true, format: pctf },
                { key: "multiple", label: "Equity multiple", numeric: true, format: (v: number | null) => (v === null ? "—" : `${v.toFixed(2)}x`) }]} />
            </div>
          </Card>
        </div>
        {inputsNote}
      </>
    ),
    debt: (
      <>
        <div className="tiles">
          <Tile href="/portfolio" label="Loans" value={fmt(refi.length, "num")} note={`Next maturity ${dash(refi.filter((r) => r.maturity).sort((a, b) => a.maturity!.localeCompare(b.maturity!))[0]?.maturity ?? null)}`} />
          <Tile href="/inputs" label="Worth pricing a refinance" value={fmt(refi.filter((r) => /Worth|near/.test(r.verdict)).length, "num")} note="By rate saving, cash-out or maturity" />
          <Tile label="Still need inputs" value={fmt(refi.filter((r) => r.missing.length).length, "num")} note="Prepayment date, balance or refinance rate" href="/inputs" />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="When prepayment ends, and whether to refinance" desc={`Max loan = the lower of ${settings.target_ltv}% of value and the loan that keeps DSCR at ${settings.target_dscr}x on a 30-year amortisation at today's rate. Cash-out = max loan − balance.`}>
            <div className="wide">
              <DataTable rows={refi} rowHref={() => "/inputs"} columns={[
                { key: "name", label: "Building" }, { key: "lender", label: "Lender", format: (v: string | null) => v ?? "—" }, { key: "rate", label: "Rate", numeric: true, format: (v: number | null) => (v === null ? "—" : `${Number(v)}%`) },
                { key: "maturity", label: "Matures", format: dash }, { key: "months_to_maturity", label: "Months", numeric: true, format: (v: number | null) => (v === null ? "—" : String(v)) },
                { key: "prepay", label: "Prepayment" }, { key: "balance", label: "Balance", numeric: true, format: usd }, { key: "dscr", label: "DSCR", numeric: true, format: (v: number | null) => (v === null ? "—" : `${v.toFixed(2)}x`) }, { key: "ltv", label: "LTV", numeric: true, format: pctf }, { key: "market_rate", label: "Today's rate", numeric: true, format: (v: number | null) => (v === null ? "—" : `${v}%`) },
                { key: "max_loan", label: "Max new loan", numeric: true, format: usd }, { key: "cash_out", label: "Cash-out", numeric: true, format: usd },
                { key: "annual_saving", label: "Interest saved / yr", numeric: true, format: usd }, { key: "verdict", label: "Read" }]} />
            </div>
          </Card>
        </div>
        <Callout><b>What is and is not known.</b> AppFolio gives each loan&apos;s lender, rate and maturity. It does not give balances, payments or prepayment terms, so those come from the Inputs page. Lender minimum DSCR ({BENCH.dscr.text}) and the {settings.target_ltv}% loan-to-value ceiling are typical agency small-loan terms, not a quote. Ask a lender for current rates before relying on a cash-out figure.</Callout>
      </>
    ),
    tax: (
      <>
        <div className="cards">
          <Card title="Cook County AHSAP: where to look" desc="The Affordable Housing Special Assessment Program lowers a building's assessed value in exchange for keeping rents affordable. A first screen only: it uses what AppFolio shows and says what is still needed.">
            <DataTable rows={ahsap} columns={[
              { key: "name", label: "Building" }, { key: "units", label: "Units", numeric: true }, { key: "unitTest", label: "Size test" }, { key: "rehab", label: "Recent rehab" },
              { key: "tax", label: "Property tax / yr", numeric: true, format: usd }, { key: "taxShare", label: "% of revenue", numeric: true, format: pctf },
              { key: "avgRent", label: "Avg rent", numeric: true, format: usd }, { key: "verdict", label: "Read" }]} />
          </Card>
        </div>
        <Callout><b>What AHSAP needs</b> (<a href="https://www.cookcountyassessoril.gov/frequently-asked-questions-ahsap" target="_blank" rel="noreferrer">Cook County Assessor FAQ</a>): a multifamily building of at least 7 rental units, new construction or substantial rehabilitation (the Assessor has said completed on or after 1 January 2015), and rents and tenant incomes within limits set from HUD area median income. Applications are due before 5 September for that tax year, so the next window is 2027. All six buildings are in Cicero, which is in Cook County. <b>Still needed to decide:</b> each building&apos;s rehab history and dates, the current IHDA rent and income limits for each unit size, and what share of units already rent under them. Questions go to the Assessor&apos;s office. This is not tax advice.</Callout>
      </>
    ),
  } satisfies Record<PortfolioTab, React.ReactNode>;

  return (
    <>
      <div className="page-head"><h1>Portfolio</h1><Link href="/inputs" className="card-link no-print">Edit inputs →</Link></div>
      <p className="sub">What we own, what it is worth, what it owes, and what to do about it. Estimates are labelled.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <Tabs basePath={PORTFOLIO_BASE} initialTab={tab} key={tab} tabs={PORTFOLIO_TABS.map((x) => ({ id: x.id, label: x.label, content: panels[x.id] }))} />
    </>
  );
}
