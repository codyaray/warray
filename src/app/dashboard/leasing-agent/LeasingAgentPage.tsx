import { Chart } from "@/components/Chart";
import { LocalDate } from "@/components/LocalDate";
import { Tabs } from "@/components/Tabs";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt, isoDay } from "@/lib/format";
import { funnelTotals, listedOn, stage, type FunnelUnit } from "@/lib/leasing-funnel";
import { leasingData } from "@/lib/metrics/leasing";
import { getPeriod } from "@/lib/period-server";
import { getScope } from "@/lib/scope";
import { LA_BASE, LA_TABS, type LaTab } from "./tabs";

export default async function LeasingAgentPage({ tab }: { tab: LaTab }) {
  const scope = await getScope();
  const period = await getPeriod();
  const d = await leasingData(scope.ids, period);
  const t = d.tiles, p = d.inPeriod;
  const per = period.id === "t12" ? "T12" : period.id === "t3" ? "T3" : period.label;
  const conv = p.leads ? (100 * p.apps) / p.leads : null;
  const exp90 = d.expirations.slice(0, 3).reduce((s, r) => s + (r.expiring as number), 0);

  const tVacant = <Tile href={`${LA_BASE}/moves`} label="Vacant units" value={fmt(t.vacant, "num")} note={`${t.ready_vacant} rent-ready · ${t.notice} on notice`} status={t.vacant === 0 ? "good" : t.vacant > 3 ? "serious" : "warning"} bench="physicalOccupancy" />;
  const tDays = <Tile href="/dashboard/property-manager/leases" label="Avg days vacant (vacant units)" value={t.avg_vacant_days === null ? "n/a" : fmt(t.avg_vacant_days, "days")} note="Since last move-out" bench="daysVacant" />;
  const tAsk = <Tile href="/dashboard/asset-manager/income" label="Asking rent vs market (vacant)" value={t.avg_ask_vs_market === null ? "n/a" : fmt(t.avg_ask_vs_market, "pct")} note="Advertised rent over market rent" />;
  const tLeads = <Tile href={`${LA_BASE}/pipeline`} label={`Leads, ${per}`} value={fmt(p.leads, "num")} note={`${fmt(t.leads_total, "num")} on file since ${t.first_lead?.slice(0, 10) ?? "n/a"}`} />;
  const tApps = <Tile href="/dashboard/leasing-agent/pipeline" label={`Applications → approved, ${per}`} value={`${p.apps_approved} of ${p.apps}`} note={p.avg_days_conv === null ? "No conversion time yet" : `Avg ${fmt(p.avg_days_conv, "days")} to convert`} />;
  const tConv = <Tile href="/dashboard/leasing-agent/pipeline" label={`Applications per lead, ${per}`} value={conv === null ? "n/a" : fmt(conv, "pct")} note="Applications received ÷ leads received in the period" bench="leadToLease" />;
  const tExp = <Tile href={`${LA_BASE}/moves`} label="Leases expiring, next 90 days" value={fmt(exp90, "num")} note="Renewal or re-let pipeline" bench="renewalRate" />;

  const toFill = (
    <Card title="Units to fill" desc="Vacant or on notice, oldest vacancy first." href={`${LA_BASE}/funnel`} hrefLabel="Funnel">
      <DataTable rows={d.vacant} columns={[
        { key: "property_name", label: "Property" }, { key: "unit_name", label: "Unit" }, { key: "rent_roll_status", label: "Status" },
        { key: "bedrooms", label: "Beds", numeric: true }, { key: "advertised_rent", label: "Asking", numeric: true, format: (v: number) => fmt(v, "usd") },
        { key: "market_rent", label: "Market", numeric: true, format: (v: number) => fmt(v, "usd") },
        { key: "days_vacant", label: "Days vacant", numeric: true, format: (v: number | null) => (v === null ? "" : String(v)) },
        { key: "rent_ready", label: "Ready", format: (v: boolean) => (v ? "Yes" : "No") }]} />
    </Card>
  );
  const f = funnelTotals(d.funnel);
  const day = (iso: string | null) => (iso === null ? "" : isoDay(iso, "UTC"));
  const localDay = (key: "last_showing_at" | "next_showing_at") =>
    function ShowingDay(r: Record<string, unknown>) { return r[key] ? <LocalDate iso={String(r[key])} /> : ""; };
  const funnel = (
    <>
      <div className="tiles">
        <Tile label="Listed" value={`${f.listed} of ${f.units}`} note="Units to fill that AppFolio has posted" />
        <Tile label="Leads" value={fmt(f.leads, "num")} note="For these units" />
        <Tile label="Showings" value={fmt(f.showings, "num")} note={f.lastShowing === null ? "None recorded" : `Most recent ${day(f.lastShowing)}`} />
        <Tile label="Applications" value={fmt(f.applications, "num")} note={`${f.open} still open`} />
        <Tile label="Screened" value={fmt(f.screened, "num")} note="Applications with a screening date" />
        <Tile label="Approved" value={fmt(f.approved, "num")} note="Approved or converted" />
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="Funnel by unit" desc="Vacant, on notice, being evicted or with an open application. Counts start at the last tenant's move-in.">
          <DataTable itemLabel="units" rows={d.funnel.map((u) => ({ ...u, listed: listedOn(u), stage: stage(u) }))} columns={[
            { key: "property_name", label: "Property" }, { key: "unit_name", label: "Unit" }, { key: "rent_roll_status", label: "Status" },
            { key: "days_vacant", label: "Days vacant", numeric: true }, { key: "listed", label: "Listed" },
            { key: "leads", label: "Leads", numeric: true }, { key: "showings", label: "Showings", numeric: true },
            { key: "showings_canceled", label: "Marked canceled", numeric: true },
            { key: "last_showing_at", label: "Last showing", format: (v: FunnelUnit["last_showing_at"]) => day(v), render: localDay("last_showing_at") },
            { key: "next_showing_at", label: "Next showing", format: (v: FunnelUnit["next_showing_at"]) => day(v), render: localDay("next_showing_at") },
            { key: "applications", label: "Applications", numeric: true }, { key: "stage", label: "Furthest stage" }]} />
        </Card>
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="Applications" desc="Every application on file, newest first, with AppFolio's own status. No applicant names.">
          <DataTable itemLabel="applications" rows={d.applications} columns={[
            { key: "property_name", label: "Property" }, { key: "unit_name", label: "Unit" }, { key: "received_on", label: "Received" },
            { key: "status", label: "AppFolio status" }, { key: "screening", label: "Screening" }, { key: "screened_on", label: "Screened" },
            { key: "fee_paid", label: "Fee paid" }, { key: "decided_on", label: "Decided" }, { key: "desired_move_in", label: "Wants to move in" }]} />
        </Card>
      </div>
      {f.showings > 0 && (
        <Callout><b>Check showing statuses.</b> AppFolio marks {fmt(f.canceled, "num")} of these {fmt(f.showings, "num")} showings canceled and {fmt(f.completed, "num")} completed, so the count is of showings booked, not showings known to have happened.</Callout>
      )}
    </>
  );

  const panels = {
    overview: (
      <>
        <div className="tiles">{tVacant}{tDays}{tAsk}{tLeads}{tApps}{tExp}</div>
        <div className="cards" style={{ marginTop: 8 }}>{toFill}</div>
        <p className="more">More on the other tabs: the funnel by unit, leads and applications, and move-ins, move-outs and lease expirations.</p>
      </>
    ),
    funnel,
    pipeline: (
      <>
        <div className="tiles">{tLeads}{tApps}{tConv}</div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="New leads per week, by source" desc="Guest cards received, last 26 weeks.">
            <Chart drill="/drill/leads?x={x}" data={d.leadsWeekly} x="month" xKind="text" fmt="num" stacked series={[{ key: "showmojo", label: "ShowMojo" }, { key: "zillow", label: "Zillow" }, { key: "apartments_com", label: "Apartments.com" }, { key: "other", label: "Other / none" }]} />
          </Card>
          <Card title="Leads by source" desc={`Where inquiries came from, ${per}.`}>
            <DataTable rows={d.leadsBySource} columns={[{ key: "source", label: "Source" }, { key: "leads", label: "Leads", numeric: true }]} />
          </Card>
          <Card title="Applications by status" desc={`Received ${per}.`}>
            <DataTable rows={d.appsByStatus} columns={[{ key: "status", label: "Status" }, { key: "apps", label: "Applications", numeric: true }]} />
          </Card>
        </div>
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
