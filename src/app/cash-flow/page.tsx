import { MissingAccounts } from "@/components/MissingAccounts";
import { requirePermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/permissions";
import { Chart } from "@/components/Chart";
import { Breadcrumb, Callout, Card, DataTable, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { cashFlowByProperty, cashFlowMonthly } from "@/lib/metrics/cashflow";
import { portfolioData } from "@/lib/metrics/portfolio";
import { getPeriod } from "@/lib/period-server";
import { position, returnOn } from "@/lib/returns";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");
const pctf = (v: number | null) => (v === null ? "—" : fmt(v, "pct"));

export default async function CashFlowPage({ searchParams }: { searchParams: Promise<{ e?: string; period?: string }> }) {
  const { roles } = await requirePermission("financials.read");
  const investor = can(roles, "investments.read"); // returns on equity
  const sp = await searchParams;
  const scope = await getScope(sp.e);
  const isEntity = !!sp.e && !scope.isAll;
  const period = await getPeriod(sp.period);
  const [monthly, byProperty, { props, settings }] = await Promise.all([cashFlowMonthly(scope.ids), cashFlowByProperty(scope.ids, period), investor ? portfolioData(null) : { props: [], settings: null }]);
  // Totals come from the period query: the monthly series only holds the last 24 months, for the charts.
  const total = (k: "noi" | "debt_service" | "distributions" | "contributions") => byProperty.reduce((s, r) => s + r[k], 0);
  const noi = total("noi"), debt = total("debt_service");
  const cfads = noi - debt, dist = total("distributions"), contrib = total("contributions");
  const net = cfads - dist;
  // Returns are yearly rates: a shorter period is scaled up. Equity and cash invested are as of today.
  const yearly = (v: number) => (v * 12) / period.months;
  const pos = settings && position(props, scope.ids, settings);
  const annualised = period.months === 12 ? "" : ", annualised";
  const propertyRows = byProperty.map((r) => {
    if (!settings) return r;
    const x = position(props, [Number(r.id.slice(2))], settings);
    return { ...r, coc: returnOn(yearly(r.cfads), x.invested), yield: returnOn(yearly(r.cfads), x.equity) };
  });
  const pnlBase = `/pnl?${new URLSearchParams({ ...(sp.e ? { e: sp.e } : {}), ...(sp.period ? { period: sp.period } : {}) })}`;
  const at = (id: string, trace: string) => `/pnl?${new URLSearchParams({ ...(sp.e ? { e: sp.e } : {}), ...(sp.period ? { period: sp.period } : {}), trace }).toString()}#${id}`;
  const link = (over: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries({ e: sp.e, period: sp.period, ...over }).filter(([, v]) => v) as [string, string][]).toString();
    return `/cash-flow${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <Breadcrumb items={isEntity ? [{ label: "Cash flow", href: "/cash-flow" }, { label: scope.label }] : [{ label: "Cash flow" }]} />
      <div className="page-head"><h1>Cash flow{isEntity ? ` · ${scope.label}` : ""}</h1></div>
      <p className="sub">{period.label}. NOI, less mortgage interest and principal, less owner distributions. Cash basis.</p>
      <MissingAccounts needs={["interest", "principal"]} />

      <div className="tiles">
        <Tile href={at("line-noi", "noi")} label="NOI" value={usd(noi)} note="Revenue − operating expenses. Click to see how in the P&L" />
        <Tile href={at("line-debt", "debt")} label="Debt service" value={usd(debt)} note="Mortgage interest + principal" />
        <Tile href={at("line-cfads", "cfads")} label="Cash flow after debt service" value={usd(cfads)} note="NOI less mortgage interest and principal. Click to see this line in the P&L" />
        <Tile href={at("line-distributions", "distributions")} label="Owner distributions" value={usd(dist)} note={`Contributions in the period: ${usd(contrib)}`} />
        <Tile href={at("line-cfdist", "cfdist")} label="Cash flow after distributions" value={usd(net)} status={net >= 0 ? "good" : "warning"} note="What is left after debt service and distributions" />
      </div>
      {pos && (
        <div className="tiles" style={{ marginTop: 8 }}>
          <Tile href="/portfolio/returns?trace=cashOnCash#return-cash" label={`Cash-on-cash${annualised}`} value={pctf(returnOn(yearly(cfads), pos.invested))} note={pos.invested === null ? pos.problem ?? "Enter cash invested on the Inputs page" : `Cash flow after debt service ÷ ${usd(pos.invested)} cash invested`} />
          <Tile href="/portfolio/returns?trace=cashOnCash#return-cash" label={`Cash yield on equity${annualised}`} value={pctf(returnOn(yearly(cfads), pos.equity))} note={pos.equity === null ? pos.problem ?? "No equity estimate" : `Cash flow after debt service ÷ ${usd(pos.equity)} estimated equity today`} />
          <Tile href="/portfolio/returns?trace=cashOnCash#return-cash" label={`Distribution yield${annualised}`} value={pctf(returnOn(yearly(dist), pos.invested))} note="Owner distributions ÷ cash invested" />
        </div>
      )}

      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="Cash flow by month" desc="Bars: cash flow after debt service. Lines: owner distributions and what is left after them. Click a month for its P&L.">
          <Chart data={monthly} x="month" fmt="usd" drill={`/pnl?${new URLSearchParams({ ...(sp.e ? { e: sp.e } : {}), period: "m:{x}" }).toString().replace("%7Bx%7D", "{x}")}`}
            series={[{ key: "cfads", label: "After debt service", kind: "bar" }, { key: "distributions", label: "Distributions", kind: "line", color: 1 }, { key: "net_after_dist", label: "After distributions", kind: "line", color: 2 }]} />
        </Card>
        <Card title="From NOI to cash left" desc="Each step, by month.">
          <Chart data={monthly} x="month" fmt="usd" series={[{ key: "noi", label: "NOI", kind: "line" }, { key: "interest", label: "Interest", kind: "line", color: 1 }, { key: "principal", label: "Principal", kind: "line", color: 2 }]} />
        </Card>
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title={isEntity ? "This building" : "By property"} desc={isEntity ? undefined : "Click a property to see its own cash flow."}>
          <DataTable rows={propertyRows} rowHref={isEntity ? undefined : (r) => link({ e: r.id as string })} columns={[
            { key: "name", label: "Property" }, { key: "noi", label: "NOI", numeric: true, format: usd }, { key: "debt_service", label: "Debt service", numeric: true, format: usd },
            { key: "cfads", label: "After debt service", numeric: true, format: usd }, { key: "distributions", label: "Distributions", numeric: true, format: usd },
            { key: "net", label: "After distributions", numeric: true, format: usd },
            ...(investor ? [{ key: "coc", label: "Cash-on-cash", numeric: true, format: pctf }, { key: "yield", label: "Cash yield on equity", numeric: true, format: pctf }] : [])]} />
        </Card>
      </div>
      <Callout><b>Definition.</b> Cash flow after distributions = NOI − mortgage interest − mortgage principal − owner distributions. Owner contributions are shown separately and not added back. Capital spending that AppFolio books to the balance sheet (building and construction accounts) is outside these numbers. Property tax is posted only through 2025-12, and the 2025 renovation spend sits in operating expense, so earlier periods are lower than a normalised view would show.</Callout>
    </>
  );
}
