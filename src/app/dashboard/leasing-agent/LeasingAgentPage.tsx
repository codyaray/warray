import { Chart } from "@/components/Chart";
import { Tabs } from "@/components/Tabs";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { leasingData } from "@/lib/metrics/leasing";
import { getScope } from "@/lib/scope";
import { LA_BASE, LA_TABS, type LaTab } from "./tabs";

export default async function LeasingAgentPage({ tab }: { tab: LaTab }) {
  const scope = await getScope();
  const d = await leasingData(scope.ids);
  const t = d.tiles;
  const conv = t.leads_total ? (100 * t.apps_total) / t.leads_total : null;
  const exp90 = d.expirations.slice(0, 3).reduce((s, r) => s + (r.expiring as number), 0);

  const tVacant = <Tile href={`${LA_BASE}/moves`} label="Vacant units" value={fmt(t.vacant, "num")} note={`${t.ready_vacant} rent-ready · ${t.notice} on notice`} status={t.vacant === 0 ? "good" : t.vacant > 3 ? "serious" : "warning"} bench="physicalOccupancy" />;
  const tDays = <Tile href="/dashboard/property-manager/leases" label="Avg days vacant (vacant units)" value={t.avg_vacant_days === null ? "n/a" : fmt(t.avg_vacant_days, "days")} note="Since last move-out" bench="daysVacant" />;
  const tAsk = <Tile href="/dashboard/asset-manager/income" label="Asking rent vs market (vacant)" value={t.avg_ask_vs_market === null ? "n/a" : fmt(t.avg_ask_vs_market, "pct")} note="Advertised rent over market rent" />;
  const tLeads = <Tile href={`${LA_BASE}/pipeline`} label="Leads, last 30 days" value={fmt(t.leads_30d, "num")} note={`${fmt(t.leads_total, "num")} on file since ${t.first_lead?.slice(0, 10) ?? "n/a"}`} />;
  const tApps = <Tile href="/dashboard/leasing-agent/pipeline" label="Applications → approved" value={`${t.apps_approved} of ${t.apps_total}`} note={t.avg_days_conv === null ? "No conversion time yet" : `Avg ${fmt(t.avg_days_conv, "days")} to convert`} />;
  const tConv = <Tile href="/dashboard/leasing-agent/pipeline" label="Applications per lead" value={conv === null ? "n/a" : fmt(conv, "pct")} note="Report window is short; see note" bench="leadToLease" />;
  const tExp = <Tile href={`${LA_BASE}/moves`} label="Leases expiring, next 90 days" value={fmt(exp90, "num")} note="Renewal or re-let pipeline" bench="renewalRate" />;

  const toFill = (
    <Card title="Units to fill" desc="Vacant or on notice, oldest vacancy first.">
      <DataTable rows={d.vacant} columns={[
        { key: "property_name", label: "Property" }, { key: "unit_name", label: "Unit" }, { key: "rent_roll_status", label: "Status" },
        { key: "bedrooms", label: "Beds", numeric: true }, { key: "advertised_rent", label: "Asking", numeric: true, format: (v: number) => fmt(v, "usd") },
        { key: "market_rent", label: "Market", numeric: true, format: (v: number) => fmt(v, "usd") },
        { key: "days_vacant", label: "Days vacant", numeric: true, format: (v: number | null) => (v === null ? "" : String(v)) },
        { key: "rent_ready", label: "Ready", format: (v: boolean) => (v ? "Yes" : "No") }]} />
    </Card>
  );
  const limits = (
    <Callout><b>Limits of the data.</b> AppFolio&apos;s lead and application reports currently return only about the last month ({t.first_lead?.slice(0, 10) ?? "n/a"} onward), so funnel rates are indicative and there is no multi-month lead trend yet. Tours and showings are not in the reports we can read.</Callout>
  );

  const panels = {
    overview: (
      <>
        <div className="tiles">{tVacant}{tDays}{tAsk}{tLeads}{tApps}{tExp}</div>
        <div className="cards" style={{ marginTop: 8 }}>{toFill}</div>
        <p className="more">More on the other tabs: leads and applications, and move-ins, move-outs and lease expirations.</p>
      </>
    ),
    pipeline: (
      <>
        <div className="tiles">{tLeads}{tApps}{tConv}</div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="New leads per week, by source" desc="Guest cards received.">
            <Chart drill="/drill/leads?x={x}" data={d.leadsWeekly} x="month" xKind="text" fmt="num" stacked series={[{ key: "showmojo", label: "ShowMojo" }, { key: "zillow", label: "Zillow" }, { key: "apartments_com", label: "Apartments.com" }, { key: "other", label: "Other / none" }]} />
          </Card>
          <Card title="Leads by source" desc="Where inquiries come from.">
            <DataTable rows={d.leadsBySource} columns={[{ key: "source", label: "Source" }, { key: "leads", label: "Leads", numeric: true }]} />
          </Card>
          <Card title="Applications by status">
            <DataTable rows={d.appsByStatus} columns={[{ key: "status", label: "Status" }, { key: "apps", label: "Applications", numeric: true }]} />
          </Card>
        </div>
        {limits}
      </>
    ),
    moves: (
      <>
        <div className="tiles">{tExp}{tVacant}</div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Lease expirations, next 12 months" desc="Leases ending, from the rent roll.">
            <Chart drill="/drill/lease-ends?x={x}" data={d.expirations} x="month" fmt="num" series={[{ key: "expiring", label: "Leases ending", kind: "bar" }]} />
          </Card>
          <Card title="Move-ins and move-outs" desc="Leasing velocity: tenancies starting and ending each month." bench="turnover">
            <Chart drill="/drill/moves?x={x}" data={d.moves} x="month" fmt="num" series={[{ key: "move_ins", label: "Move-ins", kind: "bar" }, { key: "move_outs", label: "Move-outs", kind: "bar", color: 1 }]} />
          </Card>
        </div>
      </>
    ),
  } satisfies Record<LaTab, React.ReactNode>;

  return (
    <>
      <div className="page-head"><h1>Leasing agent</h1></div>
      <p className="sub">What do I need to lease, and how is the funnel doing? Units only: no tenant names.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <Tabs basePath={LA_BASE} initialTab={tab} key={tab} tabs={LA_TABS.map((x) => ({ id: x.id, label: x.label, content: panels[x.id] }))} />
    </>
  );
}
