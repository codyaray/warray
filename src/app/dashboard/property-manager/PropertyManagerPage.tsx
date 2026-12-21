import Link from "next/link";
import { MissingAccounts } from "@/components/MissingAccounts";
import { can } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { Chart } from "@/components/Chart";
import { Tabs } from "@/components/Tabs";
import { Callout, Card, DataTable, ScopeNote, Tile, WatchList, type Status } from "@/components/ui";
import { BENCH } from "@/lib/benchmarks";
import { fmt, pct } from "@/lib/format";
import { watchList } from "@/lib/metrics/anomalies";
import { propertyData } from "@/lib/metrics/property";
import { getScope } from "@/lib/scope";
import { PM_BASE, PM_TABS, type PmTab } from "./tabs";

export default async function PropertyManagerPage({ tab }: { tab: PmTab }) {
  const money = can((await requireSession()).roles, "financials.read");
  const scope = await getScope();
  const [d, watch] = await Promise.all([propertyData(scope.ids), money ? watchList(scope.ids) : null]);
  const t = d.tiles;
  const occ = pct(t.occupied, t.units);
  const occStatus: Status | undefined = occ === null ? undefined : occ >= 95 ? "good" : occ >= 90 ? "warning" : "serious";
  const lastC = d.collection[d.collection.length - 1];
  const c3 = d.collection.slice(-3);
  const inMonth3 = pct(c3.reduce((s, r) => s + (r.collected_in_month as number), 0), c3.reduce((s, r) => s + (r.scheduled as number), 0));
  const delqPct = lastC ? pct(lastC.arrears_current as number, lastC.scheduled as number) : null;
  const turnsLast = d.turns.slice(-6);
  const turnDays = turnsLast.length ? turnsLast.reduce((s, r) => s + (r.avg_days as number), 0) / turnsLast.length : null;
  const res = d.woMonthly.slice(-4, -1).map((r) => r.resident_days_to_complete as number | null).filter((v): v is number => v !== null);
  const resDays = res.length ? res.reduce((a, b) => a + b, 0) / res.length : null;

  const tOcc = <Tile href={`${PM_BASE}/leases`} label="Physical occupancy" value={fmt(occ, "pct")} status={occStatus} note={`${t.occupied} of ${t.units} units · ${t.vacant} vacant · ${t.notice} on notice`} bench="physicalOccupancy" />;
  const tColl = <Tile href="/ledger" label="Rent collected ÷ gross scheduled rent" value={lastC ? fmt(lastC.pct_in_month as number | null, "pct") : "n/a"} note={`${lastC?.month}: ${fmt(lastC?.collected_in_month as number | null, "usd")} of ${fmt(lastC?.scheduled as number | null, "usd")} · last 3 mo ${fmt(inMonth3, "pct")}`} />;
  const tUnpaid = <Tile href={`${PM_BASE}/rent`} label="Unpaid rent at last month-end" value={fmt(lastC?.arrears_current as number | null, "usd")} status={delqPct === null ? undefined : delqPct < 3 ? "good" : delqPct < 8 ? "warning" : "serious"} note={`${fmt(delqPct, "pct")} of ${lastC?.month} scheduled rent. Today ${fmt(t.past_due, "usd")} across ${t.past_due_units} units, including this month's rent`} />;
  const tLeases = <Tile href={`${PM_BASE}/leases`} label="Leases ending in 60 days" value={fmt(t.leases_60, "num")} note={`${t.mtm} occupied units are past lease end (month-to-month)`} bench="renewalRate" />;
  const tWo = <Tile href="/insights/maintenance" label="Open work orders" value={fmt(t.open_wo, "num")} note={`Avg age ${fmt(t.avg_age, "days")} · ${t.urgent_open} urgent`} />;
  const tTurn = <Tile href={`${PM_BASE}/maintenance`} label="Unit turn time" value={turnDays === null ? "n/a" : fmt(turnDays, "days")} note="Avg of turns finished in the last 6 months; AppFolio target ~10 d" bench="daysVacant" />;

  const cOcc = (
    <Card href={`${PM_BASE}/leases`} hrefLabel="Properties" title="Physical occupancy" desc="Month-end share of units with an active tenancy, rebuilt from move-in and move-out dates." bench="physicalOccupancy">
      <Chart data={d.occupancy} x="month" fmt="pct" series={[{ key: "physical", label: "Physical occupancy", kind: "line" }]} refLines={[{ y: BENCH.physicalOccupancy.line, label: "Chicago ~95%" }]} domain={[40, 100]} />
    </Card>
  );
  const cColl = (
    <Card href="/ledger" hrefLabel="Rent ledger" title="Rent collected as % of gross scheduled rent" desc="Scheduled = rent charged for the month. In month = paid during that month; to date = eventually paid, oldest balances first.">
      <Chart data={d.collection} x="month" fmt="pct" series={[{ key: "pct_in_month", label: "Collected in month", kind: "line" }, { key: "pct_to_date", label: "Collected to date", kind: "line", color: 1 }]} domain={[80, 110]} refLines={[{ y: 100, label: "100%" }]} />
    </Card>
  );

  const panels = {
    overview: (
      <>
        <div className="tiles">{tOcc}{tColl}{tUnpaid}{tLeases}{tWo}{tTurn}</div>
        <div className="cards" style={{ marginTop: 8 }}>{cOcc}{cColl}{watch && <WatchList items={watch} />}</div>
        <p className="more">More on the other tabs: delinquency aging and former-tenant balances, work orders and turns, lease expirations and the property scorecard.</p>
      </>
    ),
    rent: (
      <>
        <div className="tiles">{tColl}{tUnpaid}<Tile href="/ledger" label="Former-tenant balances" value={fmt(lastC?.balance_former_tenants as number | null, "usd")} note="Unpaid rent from past tenants, not in AppFolio's aging" /></div>
        <div className="cards" style={{ marginTop: 8 }}>
          {cColl}
          <Card title="Scheduled vs collected rent ($)" desc="Rent charged each month vs rent paid.">
            <Chart data={d.collection} x="month" fmt="usd" series={[{ key: "scheduled", label: "Scheduled", kind: "line" }, { key: "collected_in_month", label: "Collected in month", kind: "area", color: 1 }]} />
          </Card>
          <Card title="Current tenants: unpaid rent at month-end" desc="Rent still owed by tenants charged that month, after applying every payment oldest-first.">
            <Chart drill="/drill/unpaid-rent?x={x}" data={d.collection} x="month" fmt="usd" series={[{ key: "arrears_current", label: "Unpaid rent", kind: "bar" }]} />
          </Card>
          <Card title="Former-tenant balances on the books" desc="Unpaid rent from tenants with no charges or payments. AppFolio's aging report leaves these out; most have had no payment for years.">
            <Chart drill="/drill/former-balances?x={x}" data={d.collection} x="month" fmt="usd" series={[{ key: "balance_former_tenants", label: "Former-tenant balance", kind: "bar", color: 1 }]} />
          </Card>
          <Card title="Delinquency aging" desc="Open tenant balances by age, AppFolio snapshot.">
            <Chart drill="/drill/receivables?x={x}" data={d.delinquency} x="bucket" xKind="text" fmt="usd" series={[{ key: "amount", label: "Amount", kind: "bar" }]} />
          </Card>
          <Card title="Largest open balances by unit" desc="Unit and amount only.">
            <DataTable rows={d.delinquentUnits} columns={[{ key: "property_name", label: "Property" }, { key: "unit_name", label: "Unit" }, { key: "amount", label: "Owed", numeric: true, format: (v: number) => fmt(v, "usd") }, { key: "oldest", label: "Oldest (days)", numeric: true }]} />
          </Card>
        </div>
      </>
    ),
    maintenance: (
      <>
        <div className="tiles">
          {tWo}
          <Tile href="/insights/maintenance" label="Resident requests: days to complete" value={resDays === null ? "n/a" : fmt(resDays, "days")} note="Avg of last 3 closed months" bench="workOrderDays" />
          {tTurn}
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card href="/insights/maintenance" hrefLabel="Repeat requests" title="Work orders opened vs completed" desc="By month.">
            <Chart drill="/drill/work-orders?x={x}" data={d.woMonthly} x="month" fmt="num" series={[{ key: "opened", label: "Opened", kind: "bar" }, { key: "completed", label: "Completed", kind: "bar", color: 1 }]} />
          </Card>
          <Card title="Resident requests: days to complete" desc="Average from created to completed, by completion month." bench="workOrderDays">
            <Chart data={d.woMonthly} x="month" fmt="days" series={[{ key: "resident_days_to_complete", label: "Avg days", kind: "line" }]} />
          </Card>
          <Card title="Unit turns: days to complete" desc="Average per month the turn finished." bench="daysVacant">
            <Chart data={d.turns} x="month" fmt="days" series={[{ key: "avg_days", label: "Avg days", kind: "line" }]} refLines={[{ y: 10, label: "AppFolio target ~10 d" }]} />
          </Card>
          <Card title="Open work orders by status">
            <DataTable rows={d.woOpen} columns={[{ key: "status", label: "Status" }, { key: "n", label: "Count", numeric: true }, { key: "avg_age", label: "Avg age (days)", numeric: true }]} />
          </Card>
        </div>
      </>
    ),
    leases: (
      <>
        <div className="tiles">{tLeases}<Tile href="/dashboard/leasing-agent" label="Rent not earning (vacant units)" value={fmt(d.vacantRent, "usd")} note="Market rent per month of vacant units" />{tOcc}</div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Lease expirations, next 12 months" desc="Leases ending by month.">
            <Chart drill="/drill/lease-ends?x={x}" data={d.expirations} x="month" fmt="num" series={[{ key: "expiring", label: "Leases ending", kind: "bar" }]} />
          </Card>
          <Card title="Property scorecard" desc="Where to look first. Lowest occupancy at the top.">
            <DataTable rows={d.byProperty} columns={[
              { key: "property_name", label: "Property" }, { key: "units", label: "Units", numeric: true },
              { key: "occ_pct", label: "Occupied", numeric: true, format: (v: number) => fmt(v, "pct") },
              { key: "past_due", label: "Past due", numeric: true, format: (v: number) => fmt(v, "usd") },
              { key: "open_wo", label: "Open WOs", numeric: true }, { key: "leases_90", label: "Leases ending 90d", numeric: true }]} />
          </Card>
        </div>
        <Callout><b>Renewal rate is not available yet.</b> It needs offers sent and tenants who left instead of renewing, which AppFolio&apos;s lease reports do not give. Renewals and their rent increases are on the <Link href="/dashboard/leasing-agent/moves">Leasing agent, Moves &amp; expirations</Link> tab.</Callout>
      </>
    ),
  } satisfies Record<PmTab, React.ReactNode>;

  return (
    <>
      <div className="page-head"><h1>Property manager</h1></div>
      <p className="sub">How effectively are we operating our properties? Units only: no tenant names.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <MissingAccounts needs={["rent_income"]} />
      <Tabs basePath={PM_BASE} initialTab={tab} key={tab} tabs={PM_TABS.map((x) => ({ id: x.id, label: x.label, content: panels[x.id] }))} />
    </>
  );
}
