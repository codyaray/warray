import { MissingAccounts } from "@/components/MissingAccounts";
import { can, type Role } from "@/lib/auth/permissions";
import { Tabs } from "@/components/Tabs";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt, monthLabel } from "@/lib/format";
import { buildingRates, capexCandidates, expenseIncreases, recurringIssues, repeatUnits } from "@/lib/metrics/insights";
import { GROUP_LABELS } from "@/lib/metrics/pnl";
import { getScope } from "@/lib/scope";

export const INSIGHT_BASE = "/insights";
export const INSIGHT_TABS = [
  { id: "expenses", label: "Expense increases" },
  { id: "maintenance", label: "Repeat maintenance" },
  { id: "capex", label: "Repairs vs capex" },
] as const;
export type InsightTab = (typeof INSIGHT_TABS)[number]["id"];

const usd = (v: number) => fmt(v, "usd");

export default async function InsightsPage({ tab, roles }: { tab: InsightTab; roles: Role[] }) {
  const money = can(roles, "financials.read");
  const upkeep = can(roles, "maintenance.read");
  const scope = await getScope();
  const [inc, units, rates, issues, capex] = await Promise.all([
    money ? expenseIncreases(scope.ids) : [], upkeep ? repeatUnits(scope.ids) : [], upkeep ? buildingRates(scope.ids) : [], upkeep ? recurringIssues(scope.ids) : [], money ? capexCandidates(scope.ids) : [],
  ]);
  const utilityHits = inc.filter((r) => r.utility);
  const extra = inc.reduce((s, r) => s + r.extra_per_year, 0);
  const top = rates[0];

  const panels = {
    expenses: (
      <>
        <div className="tiles">
          <Tile href="/pnl" label="Accounts running well above normal" value={fmt(inc.length, "num")} note="Last 3 months vs the 12 months before, per property" status={inc.length === 0 ? "good" : inc.length > 5 ? "serious" : "warning"} />
          <Tile href="/pnl" label="Extra cost if it continues" value={usd(extra)} note="Per year, summed over the flagged accounts" />
          <Tile href="/pnl?g=utilities" label="Utility accounts flagged" value={fmt(utilityHits.length, "num")} note="A jump in water, gas or electric can mean a leak or a stuck meter" status={utilityHits.length ? "serious" : "good"} />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Expenses that have risen against their own history" desc="Flagged when the last 3 closed months run at least 1.5× the prior 12 and at least $250 a month more. Click a row for that account's category and months.">
            <DataTable rows={inc.map((r) => ({ ...r, group_label: GROUP_LABELS[r.expense_group] ?? r.expense_group, hint: r.utility ? "Check for a leak or meter issue" : "" }))}
              rowHref={(r) => `/pnl?e=p:${r.property_id}&g=${r.expense_group}`} columns={[
                { key: "property_name", label: "Building" }, { key: "account_name", label: "Account" }, { key: "recent", label: "Last 3 mo, per month", numeric: true, format: usd },
                { key: "base", label: "Before, per month", numeric: true, format: usd }, { key: "change_pct", label: "Change", numeric: true, format: (v: number | null) => (v === null ? "new" : `+${v}%`) },
                { key: "extra_per_year", label: "Extra per year", numeric: true, format: usd }, { key: "hint", label: "Note" }]} />
          </Card>
        </div>
      </>
    ),
    maintenance: (
      <>
        <div className="tiles">
          <Tile href="/dashboard/property-manager/maintenance" label="Units with 4+ requests in 12 months" value={fmt(units.length, "num")} note="Resident-submitted work orders" status={units.length === 0 ? "good" : "warning"} />
          <Tile href="/dashboard/property-manager/leases" label="Busiest building per unit" value={top ? top.property_name : "n/a"} note={top ? `${top.per_unit.toFixed(1)} requests per unit, ${top.vs_avg ? top.vs_avg.toFixed(1) : "n/a"}× the average` : undefined} />
          <Tile href="/insights/capex" label="Systems with repeat trouble" value={fmt(issues.length, "num")} note="Same system, same building, over 4+ months" status={issues.length ? "warning" : "good"} />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Units that keep filing requests" desc="Resident requests in the last 12 months, most first. Units only: no tenant names. 'Same household' means one occupancy filed them all.">
            <DataTable rows={units} columns={[
              { key: "property_name", label: "Building" }, { key: "unit_name", label: "Unit" }, { key: "requests", label: "Requests", numeric: true },
              { key: "top_issue", label: "Most common issue", format: (v: string | null) => v ?? "" }, { key: "last_request", label: "Latest" },
              { key: "same_tenant", label: "Same household", format: (v: boolean) => (v ? "Yes" : "No, tenant changed") }]} />
          </Card>
          <Card title="Requests per unit, by building" desc="Resident requests in the last 12 months, against the average building.">
            <DataTable rows={rates} columns={[
              { key: "property_name", label: "Building" }, { key: "units", label: "Units", numeric: true }, { key: "requests", label: "Requests", numeric: true },
              { key: "per_unit", label: "Per unit", numeric: true, format: (v: number) => v.toFixed(1) }, { key: "vs_avg", label: "vs average", numeric: true, format: (v: number | null) => (v === null ? "" : `${v.toFixed(1)}×`) }]} />
          </Card>
          <Card title="Building systems that keep coming up" desc="Requests grouped by system over 2 years. Several units hit by the same system at one building usually means a building problem, not a unit problem.">
            <DataTable rows={issues} columns={[
              { key: "property_name", label: "Building" }, { key: "system", label: "System" }, { key: "requests", label: "Requests", numeric: true },
              { key: "units_affected", label: "Units", numeric: true }, { key: "first", label: "From", format: (v: string) => monthLabel(v) }, { key: "last", label: "To", format: (v: string) => monthLabel(v) }, { key: "issues", label: "Issues" }]} />
          </Card>
        </div>
      </>
    ),
    capex: (
      <>
        <div className="tiles">
          <Tile href="/pnl?g=repairs_and_maintenance" label="Repair accounts billed repeatedly" value={fmt(capex.length, "num")} note="3+ bills and $3,000+ in 24 months at one building" status={capex.length ? "warning" : "good"} />
          <Tile href="/pnl?g=repairs_and_maintenance" label="Spent on those repairs" value={usd(capex.reduce((s, r) => s + r.total, 0))} note="Last 24 months. Compare with the cost of replacing the system" />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Small repairs that may be adding up to a capital job" desc="Repair categories billed again and again at one building. Roofing, plumbing, HVAC, electrical and elevators are the usual replace-rather-than-repair candidates.">
            <DataTable rows={capex} rowHref={(r) => `/pnl?e=p:${r.property_id}&g=repairs_and_maintenance&period=y25`} columns={[
              { key: "property_name", label: "Building" }, { key: "account_name", label: "Repair type" }, { key: "repairs", label: "Bills", numeric: true },
              { key: "months", label: "Months", numeric: true }, { key: "total", label: "Total", numeric: true, format: usd },
              { key: "first", label: "From", format: (v: string) => monthLabel(v) }, { key: "last", label: "To", format: (v: string) => monthLabel(v) }]} />
          </Card>
          <Card title="Same system, many requests" desc="From resident requests, over 2 years. Pairs with the table beside it: bills show the cost, requests show how often tenants are affected.">
            <DataTable rows={issues} columns={[
              { key: "property_name", label: "Building" }, { key: "system", label: "System" }, { key: "requests", label: "Requests", numeric: true }, { key: "units_affected", label: "Units", numeric: true }]} />
          </Card>
        </div>
        <Callout><b>How to use this.</b> These are screens, not verdicts. A building with 8 plumbing bills may have 8 unrelated problems. Look at the units and dates behind them, then price a replacement. Roof and exterior work is most often hidden in &quot;Maintenance&quot; or &quot;General Maintenance Labor&quot; lines that the account name does not reveal.</Callout>
      </>
    ),
  } satisfies Record<InsightTab, React.ReactNode>;

  return (
    <>
      <div className="page-head"><h1>Insights</h1></div>
      <p className="sub">Patterns worth a look: costs rising against their history, units and buildings that keep generating requests, and repairs that may be a capital job in disguise.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      {money && <MissingAccounts needs={["expense_groups"]} />}
      <Tabs basePath={INSIGHT_BASE} initialTab={tab} key={tab} tabs={INSIGHT_TABS.filter((x) => (x.id === "maintenance" ? upkeep : money)).map((x) => ({ id: x.id, label: x.label, content: panels[x.id] }))} />
    </>
  );
}
