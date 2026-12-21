import { MissingAccounts } from "@/components/MissingAccounts";
import { Chart } from "@/components/Chart";
import { FixedCostsCard } from "@/components/FixedCosts";
import { Tabs } from "@/components/Tabs";
import { Callout, Card, DataTable, ScopeNote, Tile, WatchList, type Status } from "@/components/ui";
import { BENCH } from "@/lib/benchmarks";
import { fmt, pct } from "@/lib/format";
import { watchList } from "@/lib/metrics/anomalies";
import { assetData } from "@/lib/metrics/asset";
import { cashByProperty, cashSeries } from "@/lib/metrics/cashflow";
import { fixedCosts } from "@/lib/metrics/pnl";
import { asPeriod, portfolioData } from "@/lib/metrics/portfolio";
import { getPeriod } from "@/lib/period-server";
import { actualLadder, position } from "@/lib/returns";
import { getScope } from "@/lib/scope";
import { AM_BASE, AM_TABS, type AmTab } from "./tabs";

export default async function AssetManagerPage({ tab }: { tab: AmTab }) {
  const scope = await getScope();
  const period = await getPeriod();
  const [d, cashRows, cashTrend, watch, fixed, portfolio] = await Promise.all([assetData(scope.ids, period), cashByProperty(scope.ids, period), cashSeries(scope.ids), watchList(scope.ids), fixedCosts(scope.ids, period), portfolioData(null, period)]);
  const pos = position(asPeriod(portfolio.props), scope.ids, portfolio.settings);
  // Everything below that says "period" covers whole closed months from the header's picker. Yearly figures scale it to 12 months.
  const inPeriod = d.perf.filter((r) => (r.month as string) >= period.from.slice(0, 7) && (r.month as string) < period.to.slice(0, 7));
  const psum = (k: string) => inPeriod.reduce((s, r) => s + ((r[k] as number) ?? 0), 0);
  const endMonth = new Date(Date.UTC(Number(period.to.slice(0, 4)), Number(period.to.slice(5, 7)) - 2, 1)).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  const per = period.id === "t12" ? "T12" : period.id === "t3" ? "T3" : period.label;
  const yearly = (v: number) => (inPeriod.length ? (v * 12) / inPeriod.length : 0);
  const pRev = psum("revenue"), pOpex = psum("opex"), pNoi = pRev - pOpex, pDs = psum("interest") + psum("principal");
  const pCfads = pNoi - pDs, pDist = psum("distributions"), pNet = pCfads - pDist;
  const pMargin = pRev > 0 ? (100 * pNoi) / pRev : null, pOpexRatio = pRev > 0 ? (100 * pOpex) / pRev : null;
  const pDscr = inPeriod.length && pDs > 0 ? pNoi / pDs : null;
  const returns = actualLadder(pos);
  // The furthest step that has all its inputs: appreciation and tax savings need assumptions.
  const [fullest] = returns.filter((r) => r.onEquity !== null).slice(-1);
  const cashOp = cashRows.reduce((t, r) => t + r.operating, 0), cashRes = cashRows.reduce((t, r) => t + r.reserves, 0), cashNeed = cashRows.reduce((t, r) => t + r.monthly_need, 0);
  const last = d.perf[d.perf.length - 1];
  const g = d.gpr.map((r) => ({ month: r.month as string, gpr: r.gpr as number, collected: r.collected as number, pct: pct(r.collected as number, r.gpr as number) }));
    const gp = g.filter((r) => r.month >= period.from.slice(0, 7) && r.month < period.to.slice(0, 7));
  const gprP = pct(gp.reduce((s, r) => s + r.collected, 0), gp.reduce((s, r) => s + r.gpr, 0));
  const dscr = pDscr;
  const dscrStatus: Status | undefined = dscr === null || dscr === undefined ? undefined : dscr >= 1.25 ? "good" : dscr >= 1.0 ? "warning" : "critical";
  const opexUnit = inPeriod.length ? yearly(pOpex) / Math.max(d.units, 1) : null;
  const nextLoan = d.loans[0];
  const perfCf = d.perf.map((r) => ({ ...r, net_after_dist: (r.cash_flow as number) - (r.distributions as number) }));

  const tGpr = <Tile href="/ledger" label="Rent collected ÷ gross potential rent" value={gp.length ? fmt(gprP, "pct") : "n/a"} note={`${per}: ${fmt(gp.reduce((s, r) => s + r.collected, 0), "usd")} of ${fmt(gp.reduce((s, r) => s + r.gpr, 0), "usd")}`} />;
  const tNoi = <Tile href="/pnl?trace=noi#line-noi" label={`NOI, ${per}`} value={inPeriod.length ? fmt(pNoi, "usd") : "n/a"} note={`Margin ${fmt(pMargin, "pct")}`} bench="noiMargin" />;
  const tRun = <Tile href="/pnl?trace=noi#line-noi" label={period.id === "t12" ? "NOI run-rate (last 3 months × 4)" : `NOI, ${per}, annualised`} value={period.id === "t12" ? fmt(last?.r3_noi_annual as number | null, "usd") : inPeriod.length ? fmt(yearly(pNoi), "usd") : "n/a"} note={period.id === "t12" ? "Less distorted than T12 by the 2025 renovation spending" : "The period's NOI scaled to 12 months"} />;
  const tDscr = <Tile href="/cash-flow" label={`DSCR, ${per}`} value={dscr === null || dscr === undefined ? "n/a" : fmt(dscr, "x")} status={dscrStatus} note={`NOI ÷ (mortgage interest + principal).${period.id === "t12" ? ` Last-3-month run-rate: ${fmt(last?.r3_dscr as number | null, "x")}` : ""}`} bench="dscr" />;
  const tOpex = <Tile href="/pnl?trace=opexRatio#line-opex" label={`Operating expense ratio, ${per}`} value={inPeriod.length ? fmt(pOpexRatio, "pct") : "n/a"} note="Operating expenses ÷ revenue" bench="opexRatio" />;
  const tCf = <Tile href="/pnl?trace=cfdist#line-cfdist" label={`Cash flow after distributions, ${per}`} value={fmt(pNet, "usd")} note={`${fmt(pCfads, "usd")} after debt service, less ${fmt(pDist, "usd")} distributions`} />;
  const tCash = <Tile href="/cash?trace=cash#cash-total" label={`Cash vs reserves, end of ${endMonth}`} value={fmt(cashOp, "usd")} note={`Operating cash. Reserves ${fmt(cashRes, "usd")} · covers ${cashNeed > 0 ? (cashOp / cashNeed).toFixed(1) : "n/a"} months of expenses and debt service`}
    status={cashNeed > 0 ? (cashOp / cashNeed >= 3 ? "good" : cashOp / cashNeed >= 1.5 ? "warning" : "serious") : undefined} />;

  const tCoc = <Tile href="/portfolio/returns?trace=cashOnCash#return-cash" label={`Cash-on-cash, ${per}${period.months === 12 ? "" : ", annualised"}`} value={fmt(returns[0].onInvested, "pct")} note={`Cash flow after debt service ÷ cash invested. On equity today: ${fmt(returns[0].onEquity, "pct")}`} />;
  const tRoe = <Tile href={`/portfolio/returns?trace=totalReturn#return-${fullest?.key ?? "cash"}`} label={`Total return on equity, ${per}${period.months === 12 ? "" : ", annualised"}`} value={fmt(fullest?.onEquity, "pct")} note={fullest ? `${fullest.label}. Estimate` : pos.problem ?? "No equity estimate"} />;

  const cGpr = (
    <Card href="/ledger" hrefLabel="Rent ledger" title="Rent collected as % of gross potential rent" desc="Potential = market rent of every unit in the portfolio that month, vacant or not. Market rent is today's rent applied to history.">
      <Chart data={g} x="month" fmt="pct" series={[{ key: "pct", label: "Collected ÷ potential", kind: "line" }]} domain={[0, 110]} />
    </Card>
  );
  const cNoi = (
    <Card title="Revenue, operating expenses and NOI" desc="Monthly, cash basis, as AppFolio books it. Click a month for its P&L." href="/pnl" hrefLabel="Full P&L">
      <Chart data={d.perf} x="month" fmt="usd" drill="/pnl?period=m:{x}" series={[{ key: "noi", label: "NOI", kind: "bar" }, { key: "revenue", label: "Revenue", kind: "line", color: 1 }, { key: "opex", label: "Operating expenses", kind: "line", color: 2 }]} />
    </Card>
  );
  const distortion = (
    <Callout><b>Read NOI with care.</b> A renovation period booked unit turns, supplies, flooring and painting as operating expense, which depresses trailing-12-month NOI. Whether those costs are capital is a call for you and the accountant, so they are left as AppFolio reports them. Check the month property tax was last posted before reading recent NOI.</Callout>
  );

  const panels = {
    overview: (
      <>
        <div className="tiles">{tGpr}{tNoi}{tOpex}{tDscr}{tCf}{tCash}{tCoc}{tRoe}</div>
        <div className="cards" style={{ marginTop: 8 }}>{cGpr}{cNoi}<FixedCostsCard rows={fixed.rows} lastTax={fixed.lastTax} periodLabel={period.label} units={d.units} /><WatchList items={watch} /></div>
        {distortion}
        <p className="more">More on the other tabs: income detail, debt and cash flow, budget variance, and the property comparison.</p>
      </>
    ),
    income: (
      <>
        <div className="tiles">
          {tGpr}{tOpex}{tRun}
          <Tile href="/pnl?trace=opex#line-opex" label={`Operating expense per unit, ${per}${period.months === 12 ? "" : ", annualised"}`} value={fmt(opexUnit, "usd")} note={`${d.units} units`} bench="opexPerUnit" />
          <Tile href="/dashboard/property-manager/leases" label="Loss to lease, now" value={d.tiles.loss_to_lease_pct === null ? "n/a" : fmt(d.tiles.loss_to_lease_pct, "pct")} note={`${fmt(d.tiles.loss_to_lease, "usd")} a month under market on occupied units`} />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          {cGpr}
          <Card title="Rent collected vs gross potential rent ($)" desc="The gap is vacancy, concessions, loss to lease and unpaid rent.">
            <Chart data={g} x="month" fmt="usd" series={[{ key: "gpr", label: "Gross potential rent", kind: "line" }, { key: "collected", label: "Rent collected", kind: "area", color: 1 }]} />
          </Card>
          {cNoi}
          <Card title="NOI, trailing 12 months" desc="Smooths lumpy items such as insurance and tax installments.">
            <Chart data={d.perf} x="month" fmt="usd" drill="/pnl?period=m:{x}" series={[{ key: "t12_noi", label: "T12 NOI", kind: "line" }]} />
          </Card>
          <Card title="Operating expense ratio and NOI margin (T12)" desc="Share of revenue. Click for the expense breakdown and which property drives it." bench="opexRatio" href="/pnl" hrefLabel="P&L">
            <Chart data={d.perf} x="month" fmt="pct" series={[{ key: "t12_opex_ratio", label: "Opex ratio", kind: "line" }, { key: "t12_noi_margin", label: "NOI margin", kind: "line", color: 2 }]} refLines={[{ y: BENCH.opexRatio.line, label: "US opex ratio ~44%" }]} />
          </Card>
        </div>
        {distortion}
      </>
    ),
    debt: (
      <>
        <div className="tiles">
          {tDscr}{tCf}{tCash}{tCoc}{tRoe}
          <Tile href="/portfolio/debt" label="Next loan maturity" value={nextLoan ? nextLoan.maturity_date : "n/a"} note={nextLoan ? `${nextLoan.months_left} months · ${Number(nextLoan.interest_rate)}% · ${d.loans.length} loans` : undefined} bench="capRate" />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Debt service coverage" desc="NOI ÷ mortgage interest and principal. Escrow deposits excluded." bench="dscr">
            <Chart data={d.perf} x="month" fmt="x" series={[{ key: "t12_dscr", label: "DSCR (T12)", kind: "line" }, { key: "r3_dscr", label: "DSCR (last 3 months)", kind: "line", color: 1 }]} refLines={[{ y: BENCH.dscr.line, label: "Lender minimum 1.25x" }]} />
          </Card>
          <Card title="Cash flow after debt service and distributions" desc="NOI − mortgage interest − principal − owner distributions, by month. Click a month for its P&L." href="/cash-flow" hrefLabel="Cash flow detail">
            <Chart data={perfCf} x="month" fmt="usd" drill="/pnl?period=m:{x}" series={[{ key: "cash_flow", label: "After debt service", kind: "bar" }, { key: "distributions", label: "Owner distributions", kind: "line", color: 1 }, { key: "net_after_dist", label: "After distributions", kind: "line", color: 2 }]} />
          </Card>
          <Card title="Operating cash vs reserves" desc="Month-end balances. Click for the building-by-building view." href="/cash" hrefLabel="Cash & reserves">
            <Chart data={cashTrend} x="month" fmt="usd" series={[{ key: "operating", label: "Operating cash", kind: "line" }, { key: "reserves", label: "Reserves cash", kind: "line", color: 1 }, { key: "escrow", label: "Lender escrow", kind: "line", color: 2 }]} />
          </Card>
          <Card title="Loans and refinancing exposure" desc="AppFolio's loan records have no balance or payment, so only rate and maturity are shown.">
            <DataTable rows={d.loans} columns={[
              { key: "property_name", label: "Property" }, { key: "lender", label: "Lender" }, { key: "interest_rate", label: "Rate", numeric: true, format: (v: number) => `${Number(v)}%` },
              { key: "maturity_date", label: "Matures" }, { key: "months_left", label: "Months left", numeric: true }]} />
          </Card>
        </div>
        <Callout><b>Not yet available.</b> Acquisition underwriting vs actual needs data AppFolio does not provide. Value and equity are estimates: see Portfolio, Value &amp; returns.</Callout>
      </>
    ),
    budget: scope.isAll ? (
      <div className="cards">
        <Card title="Actual vs budget: operating income" desc="AppFolio's budget comparison, portfolio total.">
          <Chart drill="/pnl?period=m:{x}" data={d.budget} x="month" fmt="usd" series={[{ key: "income_actual", label: "Actual", kind: "bar" }, { key: "income_budget", label: "Budget", kind: "line", color: 1 }]} />
        </Card>
        <Card title="Actual vs budget: operating expense">
          <Chart drill="/pnl?period=m:{x}" data={d.budget} x="month" fmt="usd" series={[{ key: "expense_actual", label: "Actual", kind: "bar" }, { key: "expense_budget", label: "Budget", kind: "line", color: 1 }]} />
        </Card>
      </div>
    ) : (
      <Callout><b>Budget is portfolio-level.</b> AppFolio's budget comparison gives totals for the whole Warray group and cannot be split by property or portfolio. Clear the filter above to see it.</Callout>
    ),
    properties: (
      <Card title={`Property comparison, ${per}`} desc="Revenue, expenses and NOI per property. Click a property to see what drives its expenses." href="/pnl" hrefLabel="P&L by property">
        <DataTable rows={d.byProperty} rowHref={(r) => `/pnl?e=p:${r.property_id}`} columns={[
          { key: "property_name", label: "Property" }, { key: "units", label: "Units", numeric: true },
          { key: "revenue", label: "Revenue", numeric: true, format: (v: number) => fmt(v, "usd") },
          { key: "noi", label: "NOI", numeric: true, format: (v: number) => fmt(v, "usd") },
          { key: "noi_per_unit", label: "NOI / unit", numeric: true, format: (v: number) => fmt(v, "usd") },
          { key: "opex_per_unit", label: "Opex / unit", numeric: true, format: (v: number) => fmt(v, "usd") },
          { key: "opex_ratio", label: "Opex ratio", numeric: true, format: (v: number | null) => fmt(v, "pct") }]} />
      </Card>
    ),
  } satisfies Record<AmTab, React.ReactNode>;

  return (
    <>
      <div className="page-head"><h1>Asset manager</h1></div>
      <p className="sub">How effectively are our investments performing? Cash basis, closed months only{last ? `, through ${last.month}` : ""}.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <MissingAccounts needs={["rent_income", "interest", "principal", "operating_cash", "reserve_cash", "expense_groups"]} />
      <Tabs basePath={AM_BASE} initialTab={tab} key={tab} tabs={AM_TABS.map((x) => ({ id: x.id, label: x.label, content: panels[x.id] }))} />
    </>
  );
}
