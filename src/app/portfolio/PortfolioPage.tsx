import { MissingAccounts } from "@/components/MissingAccounts";
import Link from "next/link";
import { Chart } from "@/components/Chart";
import { Tabs } from "@/components/Tabs";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { BENCH } from "@/lib/benchmarks";
import { fmt } from "@/lib/format";
import { ahsapScreen, asPeriod, entityRollups, portfolioData, refiScreen } from "@/lib/metrics/portfolio";
import { actualLadder, position, runRateLadder } from "@/lib/returns";
import { getPeriod } from "@/lib/period-server";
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

const entities0 = (props: { entity: string | null; name: string }[]) => [...new Set(props.map((p) => p.entity ?? p.name))];

export default async function PortfolioPage({ tab }: { tab: PortfolioTab }) {
  const scope = await getScope();
  // Every property is loaded so a loan shared with buildings outside the scope can still be split.
  const period = await getPeriod();
  const { props: all, settings } = await portfolioData(null, period);
  const per = period.id === "t12" ? "last 12 months" : period.id === "t3" ? "last 3 months" : period.label;
  const yr = period.months === 12 ? "" : ", annualised";
  // Yearly cash figures come from the chosen period; values, loans and equity are as of today.
  const allP = asPeriod(all);
  const props = scope.ids === null ? all : all.filter((p) => scope.ids!.includes(p.property_id));
  const pos = position(allP, scope.ids, settings);
  const actual = actualLadder(pos), run = runRateLadder(pos);
  const returnRows = actual.map((s, i) => ({ key: s.key, label: s.label, amount: s.amount, onEquity: s.onEquity, onInvested: s.onInvested, runAmount: run[i].amount, runOnEquity: run[i].onEquity }));
  const missingReturnInputs = [
    pos.appreciation === null && settings.appreciation_rate === null && "an appreciation rate",
    pos.taxSavings === null && "a tax rate, plus each building's annual depreciation (or purchase price and the land share)",
  ].filter(Boolean);
  const returnsByEntity = entities0(props).map((e) => {
    const ids = props.filter((p) => (p.entity ?? p.name) === e).map((p) => p.property_id);
    const x = position(allP, ids, settings);
    const [cash, paydown, appreciation, tax] = actualLadder(x);
    return {
      entity: e, value: x.value, debt: x.debt, equity: x.equity, invested: x.invested, coc: cash.onInvested, yield: cash.onEquity, paydown: paydown.onEquity, appreciation: appreciation.onEquity, tax: tax.onEquity,
      multiple: x.equity !== null && x.invested ? (x.distributionsToDate + x.equity) / x.invested : null,
    };
  });
  const entities = entityRollups(props);
  const refi = refiScreen(entities, settings);
  const ahsap = ahsapScreen(props);
  const sum = (f: (p: (typeof props)[number]) => number | null) => props.reduce((s, p) => s + (f(p) ?? 0), 0);
  const missingInputs = props.filter((p) => p.loan_balance === null || p.purchase_price === null).length;
  const valueMid = sum((p) => p.value_mid), valueLow = sum((p) => p.value_low), valueHigh = sum((p) => p.value_high);
  const debt = pos.debt ?? 0;
  const debtKnown = pos.debt !== null;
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
          <Tile href="/cash-flow" label="Annual debt service" value={usd(sum((p) => p.interest_p + p.principal_p))} note={`Interest + principal, ${per}${yr}`} />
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
          <Tile href="/portfolio/returns" label="Estimated equity" value={usd(pos.equity)} note={pos.problem ?? (impliedDebt ? "Value less debt estimated from interest paid" : "Value less loan balances")} />
          <Tile href="/inputs" label="Cash invested" value={usd(pos.invested)} note={`Ledger contributions unless entered. Distributions to date ${usd(pos.distributionsToDate)}`} />
          <Tile href="/portfolio/returns?trace=cashOnCash#return-cash" label={`Cash-on-cash, ${per}${yr}`} value={pctf(actual[0].onInvested)} note="Cash flow after debt service ÷ cash invested" />
          <Tile href="/portfolio/returns?trace=cashOnCash#return-cash" label={`Cash yield on equity, ${per}${yr}`} value={pctf(actual[0].onEquity)} note="Cash flow after debt service ÷ estimated equity today" />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Total return on equity" desc={`One year of return, adding one source on each row. Run-rate uses stabilised NOI with the same period's debt payments. Appreciation is an assumption (${settings.appreciation_rate === null ? "not entered" : `${settings.appreciation_rate}% of value a year`}). Depreciation counts as the income tax it saves (${settings.tax_rate === null ? "no tax rate entered" : `${settings.tax_rate}% rate`}), not as the whole deduction.`}>
            <div className="wide">
              <DataTable plain rows={returnRows} rowId={(r) => `return-${r.key}`} columns={[
                { key: "label", label: "Return counts" }, { key: "amount", label: `${per[0].toUpperCase()}${per.slice(1)}${yr}`, numeric: true, format: usd }, { key: "onEquity", label: "On equity today", numeric: true, format: pctf },
                { key: "onInvested", label: "On cash invested", numeric: true, format: pctf }, { key: "runAmount", label: "Run-rate / yr", numeric: true, format: usd }, { key: "runOnEquity", label: "Run-rate on equity", numeric: true, format: pctf }]} />
            </div>
            {pos.problem && <p className="desc">{pos.problem}</p>}
            {missingReturnInputs.length > 0 && <p className="desc">Blank rows need {missingReturnInputs.join(" and ")} on the <Link href="/inputs">Inputs</Link> page.</p>}
            {pos.principal === 0 && pos.interest > 0 && <p className="desc">No loan principal is posted in this period, so paydown adds nothing. Check whether the loan is interest-only or the whole payment is booked as interest.</p>}
          </Card>
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title={`Returns by owner entity, ${per}${yr}`} desc="Each percentage after cash yield adds one more source, as in the table above, over estimated equity today. Equity multiple = (distributions to date + estimated equity) ÷ cash invested. Debt is per entity because loans are shared.">
            <div className="wide">
              <DataTable rows={returnsByEntity} rowHref={() => "/inputs"} columns={[
                { key: "entity", label: "Entity" }, { key: "value", label: "Est. value", numeric: true, format: usd }, { key: "debt", label: "Debt", numeric: true, format: usd }, { key: "equity", label: "Est. equity", numeric: true, format: usd },
                { key: "invested", label: "Cash invested", numeric: true, format: usd }, { key: "coc", label: "Cash-on-cash", numeric: true, format: pctf }, { key: "yield", label: "Cash yield", numeric: true, format: pctf },
                { key: "paydown", label: "+ Paydown", numeric: true, format: pctf }, { key: "appreciation", label: "+ Appreciation", numeric: true, format: pctf }, { key: "tax", label: "+ Tax savings", numeric: true, format: pctf },
                { key: "multiple", label: "Equity multiple", numeric: true, format: (v: number | null) => (v === null ? "—" : `${v.toFixed(2)}x`) }]} />
            </div>
          </Card>
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Estimated value by building" desc="Stabilised NOI ÷ cap rate, low and high of the range (or your appraisal).">
            <Chart drill="/pnl?e=p:{x}" drillKey="id" data={props.map((p) => ({ id: p.property_id, name: p.name, low: Math.round(p.value_low), high: Math.round(p.value_high) }))} x="name" xKind="text" fmt="usd" series={[{ key: "low", label: `At ${settings.cap_rate_high}% cap`, kind: "bar" }, { key: "high", label: `At ${settings.cap_rate_low}% cap`, kind: "bar", color: 1 }]} />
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
      <MissingAccounts needs={["interest", "principal", "capital_asset", "loan", "expense_groups"]} />
      <Tabs basePath={PORTFOLIO_BASE} initialTab={tab} key={tab} tabs={PORTFOLIO_TABS.map((x) => ({ id: x.id, label: x.label, content: panels[x.id] }))} />
    </>
  );
}
