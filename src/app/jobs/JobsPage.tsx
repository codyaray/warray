import { MissingAccounts } from "@/components/MissingAccounts";
import { JOB_TYPE_LABEL } from "@/lib/job-types";
import { Chart } from "@/components/Chart";
import { Tabs } from "@/components/Tabs";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { jobs, jobSpendByMonth, unlinkedBills, type Job } from "@/lib/metrics/jobs";
import { getScope } from "@/lib/scope";

export const JOBS_BASE = "/jobs";
export const JOB_TABS = [
  { id: "overview", label: "Overview" },
  { id: "turns", label: "Unit turns" },
  { id: "work-orders", label: "Work orders" },
  { id: "suggested", label: "Suggested jobs" },
  { id: "no-work-order", label: "Bills with no work order" },
] as const;
export type JobTab = (typeof JOB_TABS)[number]["id"];

const usd = (v: number) => fmt(v, "usd");
const href = (r: Record<string, unknown>) => `/jobs/detail?key=${encodeURIComponent(String(r.job_key))}`;

export default async function JobsPage({ tab }: { tab: JobTab }) {
  const scope = await getScope();
  const [all, byMonth, loose] = await Promise.all([jobs(scope.ids), jobSpendByMonth(scope.ids), unlinkedBills(scope.ids)]);
  const turns = all.filter((j) => j.kind === "Unit turn");
  const wos = all.filter((j) => j.kind === "Work order");
  const sug = all.filter((j) => j.kind === "Suggested");
  const named = all.filter((j) => j.is_named);
  const sum = (rows: Job[]) => rows.reduce((s, r) => s + r.total, 0);
  const cols = (extra: { key: string; label: string; numeric?: boolean; format?: (v: never) => string }[] = []) => [
    { key: "title", label: "Job" }, { key: "property_name", label: "Building", format: (v: string | null) => v ?? "" },
    { key: "from_date", label: "From", format: (v: string | null) => v ?? "" }, { key: "to_date", label: "To", format: (v: string | null) => v ?? "" },
    { key: "job_type", label: "Type", format: (v: string) => JOB_TYPE_LABEL[v] ?? v },
    { key: "bills", label: "Bills", numeric: true }, { key: "total", label: "Total", numeric: true, format: usd }, ...extra,
  ];
  const top = [...all].sort((a, b) => b.total - a.total).slice(0, 25);

  const panels = {
    overview: (
      <>
        <div className="tiles">
          <Tile href="/jobs/turns" label="Unit turns" value={usd(sum(turns))} note={`${turns.length} turns since 2025`} />
          <Tile href="/jobs/work-orders" label="Work-order jobs (≥ $250)" value={usd(sum(wos))} note={`${wos.length} jobs`} />
          <Tile href="/jobs/suggested" label="Suggested jobs" value={usd(sum(sug))} note={`${sug.length} clusters of bills no work order claims. ${named.length} jobs named so far`} status={sug.length ? "warning" : "good"} />
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Job spend by month" desc="Bills grouped into jobs, by when the job finished. Name a suggested job to move it between repair and capital.">
            <Chart drill="/drill/jobs?x={x}" data={byMonth} x="month" fmt="usd" stacked series={[{ key: "turns", label: "Unit turns" }, { key: "repairs", label: "Repairs" }, { key: "capital", label: "Capital", color: 3 }]} />
          </Card>
          <Card title="Biggest jobs since 2025" desc="Click a job for the bills behind it, and to name it.">
            <DataTable rows={top} rowHref={href} columns={cols()} />
          </Card>
        </div>
      </>
    ),
    turns: (
      <Card title="Unit turns" desc="One row per turn, from AppFolio's unit-turn report with the bills on its work orders. Days against the target shows the slow ones.">
        <DataTable rows={turns} rowHref={href} columns={cols([
          { key: "days", label: "Days", numeric: true, format: (v: number | null) => (v === null ? "" : String(v)) },
          { key: "target_days", label: "Target", numeric: true, format: (v: number | null) => (v === null ? "" : String(v)) }])} />
      </Card>
    ),
    "work-orders": (
      <Card title="Work-order jobs" desc="Each work order with bills, outside unit turns. Very small jobs are left out (the cutoff is a setting).">
        <DataTable rows={wos} rowHref={href} columns={cols([{ key: "vendors", label: "Vendors", format: (v: string | null) => v ?? "" }])} />
      </Card>
    ),
    suggested: (
      <>
        <Card title="Suggested jobs" desc="Repair, turn and capital bills with no work order, grouped by building, account, vendor and month, $1,000 and up. Click one to name it (for example Replaced windows) and mark it capital or repair.">
          <DataTable rows={sug} rowHref={href} columns={cols([{ key: "vendors", label: "Vendor", format: (v: string | null) => v ?? "" }])} />
        </Card>
        <Callout><b>Why these exist.</b> Nearly all of this spend should have a work order in AppFolio, but the bills were entered without one. Linking the bill to its work order, or filling in the bill&apos;s Project field, makes it a job automatically next time.</Callout>
      </>
    ),
    "no-work-order": (
      <>
        <Card title="Largest repair, turn and capital bills with no work order" desc="The 100 biggest since 2025. To check one in AppFolio, search the vendor and date. If a work order exists, the bill was entered without linking it; if not, the vendor was paid without one.">
          <DataTable rows={loose} columns={[
            { key: "bill_date", label: "Billed" }, { key: "property_name", label: "Building", format: (v: string | null) => v ?? "" }, { key: "payee_name", label: "Vendor" },
            { key: "account_name", label: "Account" }, { key: "approval_status", label: "Approval" }, { key: "amount", label: "Amount", numeric: true, format: usd },
            { key: "unpaid", label: "Unpaid", numeric: true, format: usd }]} />
        </Card>
      </>
    ),
  } satisfies Record<JobTab, React.ReactNode>;

  return (
    <>
      <div className="page-head"><h1>Jobs</h1></div>
      <p className="sub">The middle level between one bill and the P&amp;L: a unit turn, a repair, a replacement. Built from AppFolio work orders and unit turns, plus suggestions for spend no work order covers.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <MissingAccounts needs={["expense_groups"]} />
      <Tabs basePath={JOBS_BASE} initialTab={tab} key={tab} tabs={JOB_TABS.map((x) => ({ id: x.id, label: x.label, content: panels[x.id] }))} />
    </>
  );
}
