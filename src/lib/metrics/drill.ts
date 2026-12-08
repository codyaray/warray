import type { Permission } from "@/lib/auth/permissions";
import { query } from "@/lib/db";
import { monthLabel, type Fmt } from "@/lib/format";
import { cashMovements } from "@/lib/metrics/cashflow";
import { inScope } from "@/lib/scope";

// What is behind one bar of a chart. Each entry mirrors the query that draws the chart, one level less summed,
// so its total is the bar that was clicked.

export type DrillRow = Record<string, string | number | null>;
export interface DrillColumn {
  key: string;
  label: string;
  fmt?: Fmt;
  /** Added up by building and in the total row. */
  sum?: boolean;
}
export interface DrillSource {
  title: (x: string) => string;
  note: string;
  back: { label: string; href: string };
  /** Any one of these opens the page: the same chart can sit on two roles' dashboards. */
  permissions: Permission[];
  x: "month" | "week" | readonly string[];
  columns: DrillColumn[];
  rows: (x: string, ids: number[] | null) => Promise<DrillRow[]>;
  rowHref?: (row: Record<string, unknown>) => string | null;
}

const month = (x: string) => monthLabel(`${x}-01`);
/** The month's first day and the next month's, for `>= from and < to`. */
export function monthRange(x: string): { from: string; to: string } {
  const [y, m] = x.split("-").map(Number);
  return { from: `${x}-01`, to: new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10) };
}

export function validX(source: DrillSource, x: string): boolean {
  if (source.x === "month") return /^\d{4}-(0[1-9]|1[0-2])$/.test(x);
  if (source.x === "week") return /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));
  return source.x.includes(x);
}

const q = (sql: string, ids: number[] | null, x: string) => query<DrillRow>(sql, [ids, x]);
const inMonth = (col: string) => `${col} >= ($2 || '-01')::date and ${col} < ($2 || '-01')::date + interval '1 month'`;
const PROPERTY = (t: string) => `left join silver.properties p on p.org_id = ${t}.org_id and p.property_id = ${t}.property_id`;
const UNIT = (t: string) => `left join silver.units u on u.org_id = ${t}.org_id and u.unit_id = ${t}.unit_id`;

const building: DrillColumn = { key: "property_name", label: "Building" };
const unit: DrillColumn = { key: "unit_name", label: "Unit" };
const money = (key: string, label: string): DrillColumn => ({ key, label, fmt: "usd", sum: true });
const count = (key: string, label: string): DrillColumn => ({ key, label, fmt: "num", sum: true });

const unitLedger = (r: Record<string, unknown>) =>
  r.property_name && r.unit_name ? `/ledger/unit?unit=${encodeURIComponent(`${r.property_name}|${r.unit_name}`)}` : null;

const LEDGER_BACK = { label: "Rent ledger", href: "/ledger" };
const PM_BACK = { label: "Property manager", href: "/dashboard/property-manager" };
const LEASING_BACK = { label: "Leasing agent", href: "/dashboard/leasing-agent" };
const ACCT_BACK = { label: "Accountant", href: "/dashboard/accountant" };

const ledgerBalance = (active: boolean) => (x: string, ids: number[] | null) =>
  q(`
    select property_name, unit_name, sum(greatest(ending, 0))::float as owed, sum(charges)::float as scheduled, sum(paid)::float as paid
    from gold.rent_ledger
    where ${inScope("property_id")} and month = ($2 || '-01')::date and ${active ? "is_active" : "not is_active"} and ending > 0
    group by org_id, property_name, unit_name order by 3 desc`, ids, x);

export const AR_BUCKETS = ["0–30", "30–60", "60–90", "90+"] as const;
const AR_COLUMN: Record<string, string> = { "0–30": "d0_30", "30–60": "d30_60", "60–90": "d60_90", "90+": "d90_plus" };
export const AP_BUCKETS = ["Not yet due", "1–30 days late", "31–60 days late", "60+ days late"] as const;

const receivables = (x: string, ids: number[] | null) => {
  const col = AR_COLUMN[x.replace(" days", "")]; // validX limits x to the keys above
  return query<DrillRow>(`
    select p.property_name, u.unit_name, r.tenant_status, to_char(min(r.posting_date), 'YYYY-MM-DD') as oldest, sum(r.${col})::float as amount
    from silver.receivables r ${PROPERTY("r")} ${UNIT("r")}
    where ${inScope("r.property_id")}
    group by r.org_id, p.property_name, u.unit_name, r.tenant_status having sum(r.${col}) <> 0 order by 5 desc`, [ids]);
};

export const DRILLS: Record<string, DrillSource> = {
  "ledger-payments": {
    title: (x) => `Where ${month(x)}'s payments went`,
    note: "Each unit's payments that month: to its rent for the month, to older balances, or held as prepayment. Click a row's building for that unit's month-by-month ledger.",
    back: LEDGER_BACK, permissions: ["rent.read"], x: "month",
    columns: [building, unit, money("scheduled", "Scheduled"), money("paid", "Paid"), money("to_current", "→ this month"), money("to_prior", "→ older"), money("prepaid", "→ prepaid")],
    rows: (x, ids) => q(`
      select property_name, unit_name, sum(charges)::float as scheduled, sum(paid)::float as paid,
        sum(paid_to_current_charge)::float as to_current, sum(paid_to_prior_balance)::float as to_prior, sum(prepaid_added)::float as prepaid
      from gold.rent_ledger where ${inScope("property_id")} and month = ($2 || '-01')::date
      group by org_id, property_name, unit_name having sum(charges) <> 0 or sum(paid) <> 0
      order by 7 desc, 6 desc, 4 desc`, ids, x),
    rowHref: unitLedger,
  },
  "unpaid-rent": {
    title: (x) => `Unpaid rent at the end of ${month(x)}`,
    note: "Accounts with a charge or payment that month and money still owed.",
    back: PM_BACK, permissions: ["rent.read"], x: "month",
    columns: [building, unit, money("owed", "Owed"), money("scheduled", "Scheduled"), money("paid", "Paid")],
    rows: ledgerBalance(true), rowHref: unitLedger,
  },
  "former-balances": {
    title: (x) => `Former tenants' balances at the end of ${month(x)}`,
    note: "Accounts with no charge or payment that month and money still owed.",
    back: PM_BACK, permissions: ["rent.read"], x: "month",
    columns: [building, unit, money("owed", "Owed")],
    rows: ledgerBalance(false), rowHref: unitLedger,
  },
  receivables: {
    title: (x) => `Receivables ${x.replace(" days", "")} days old`,
    note: "From AppFolio's aged receivables snapshot.",
    back: PM_BACK, permissions: ["rent.read"], x: [...AR_BUCKETS, ...AR_BUCKETS.map((b) => `${b} days`)],
    columns: [building, unit, { key: "tenant_status", label: "Tenant status" }, { key: "oldest", label: "Oldest charge" }, money("amount", "Amount")],
    rows: receivables, rowHref: unitLedger,
  },
  "work-orders": {
    title: (x) => `Work orders in ${month(x)}`,
    note: "Work orders opened or completed in the month. One can be both.",
    back: PM_BACK, permissions: ["maintenance.read"], x: "month",
    columns: [building, unit, { key: "issue", label: "Issue" }, { key: "status", label: "Status" }, { key: "priority", label: "Priority" }, { key: "created_on", label: "Opened" }, { key: "completed_on", label: "Completed" }, count("opened", "Opened this month"), count("completed", "Completed this month")],
    rows: (x, ids) => q(`
      select p.property_name, u.unit_name, w.issue, w.status, w.priority,
        to_char(w.created_on, 'YYYY-MM-DD') as created_on, to_char(w.completed_on, 'YYYY-MM-DD') as completed_on,
        (case when ${inMonth("w.created_on")} then 1 else 0 end) as opened,
        (case when ${inMonth("w.completed_on")} then 1 else 0 end) as completed
      from silver.work_orders w ${PROPERTY("w")} ${UNIT("w")}
      where ${inScope("w.property_id")} and ((${inMonth("w.created_on")}) or (${inMonth("w.completed_on")}))
      order by w.created_on desc`, ids, x),
  },
  "lease-ends": {
    title: (x) => `Leases ending in ${month(x)}`,
    note: "From the current rent roll.",
    back: LEASING_BACK, permissions: ["rent.read", "dashboard.leasing_agent"], x: "month",
    columns: [building, unit, { key: "lease_to", label: "Lease ends" }, { key: "rent_roll_status", label: "Status" }, money("rent", "Rent"), count("leases", "Leases")],
    rows: (x, ids) => q(`
      select property_name, unit_name, to_char(lease_to, 'YYYY-MM-DD') as lease_to, rent_roll_status, rent::float as rent, 1 as leases
      from silver.units where ${inScope("property_id")} and ${inMonth("lease_to")} order by lease_to`, ids, x),
  },
  moves: {
    title: (x) => `Move-ins and move-outs in ${month(x)}`,
    note: "Tenancies that started or ended in the month.",
    back: LEASING_BACK, permissions: ["rent.read", "dashboard.leasing_agent"], x: "month",
    columns: [building, unit, { key: "move_in", label: "Moved in" }, { key: "move_out", label: "Moved out" }, count("move_ins", "Move-ins"), count("move_outs", "Move-outs")],
    rows: (x, ids) => q(`
      select p.property_name, u.unit_name, to_char(o.move_in, 'YYYY-MM-DD') as move_in, to_char(o.move_out, 'YYYY-MM-DD') as move_out,
        (case when ${inMonth("o.move_in")} then 1 else 0 end) as move_ins,
        (case when ${inMonth("o.move_out")} then 1 else 0 end) as move_outs
      from silver.occupancies o ${PROPERTY("o")} ${UNIT("o")}
      where ${inScope("o.property_id")} and ((${inMonth("o.move_in")}) or (${inMonth("o.move_out")}))
      order by 1, 2`, ids, x),
  },
  leads: {
    title: (x) => `Leads in the week of ${x}`,
    note: "Leads received that week.",
    back: LEASING_BACK, permissions: ["dashboard.leasing_agent"], x: "week",
    columns: [building, unit, { key: "received_on", label: "Received" }, { key: "source", label: "Source" }, { key: "status", label: "Status" }, count("leads", "Leads")],
    rows: (x, ids) => q(`
      select p.property_name, u.unit_name, to_char(l.received_on, 'YYYY-MM-DD') as received_on, l.source, l.status, 1 as leads
      from silver.leads l ${PROPERTY("l")} ${UNIT("l")}
      where ${inScope("l.property_id")} and date_trunc('week', l.received_on)::date = $2::date order by l.received_on`, ids, x),
  },
  receipts: {
    title: (x) => `Rent receipts in ${month(x)}`,
    note: "Every receipt posted to rent income, by unit and how it was paid.",
    back: ACCT_BACK, permissions: ["financials.read"], x: "month",
    columns: [building, unit, { key: "post_date", label: "Posted" }, { key: "txn_type", label: "How" }, money("amount", "Amount")],
    rows: (x, ids) => q(`
      select p.property_name, u.unit_name, to_char(g.post_date, 'YYYY-MM-DD') as post_date, g.txn_type, (g.credit - g.debit)::float as amount
      from silver.gl_lines g join silver.accounts a on a.org_id = g.org_id and a.account_id = g.account_id ${PROPERTY("g")} ${UNIT("g")}
      where a.account_class = 'rent_income' and ${inScope("g.property_id")} and g.month = ($2 || '-01')::date
      order by abs(g.credit - g.debit) desc`, ids, x),
  },
  "unpaid-bills": {
    title: (x) => `Unpaid bills: ${x.toLowerCase()}`,
    note: "Bill lines still owed, by how late they are today.",
    back: ACCT_BACK, permissions: ["financials.read"], x: AP_BUCKETS,
    columns: [building, { key: "payee_name", label: "Vendor" }, { key: "account_name", label: "Account" }, { key: "due_date", label: "Due" }, { key: "approval_status", label: "Approval" }, money("unpaid", "Unpaid")],
    rows: (x, ids) => q(`
      select p.property_name, b.payee_name, b.account_name, to_char(b.due_date, 'YYYY-MM-DD') as due_date, b.approval_status, b.unpaid::float as unpaid
      from silver.bills b ${PROPERTY("b")}
      where b.unpaid > 0 and ${inScope("b.property_id")}
        and $2 = case when b.due_date >= current_date then 'Not yet due'
                      when current_date - b.due_date <= 30 then '1–30 days late'
                      when current_date - b.due_date <= 60 then '31–60 days late' else '60+ days late' end
      order by b.due_date`, ids, x),
  },
  "owner-equity": {
    title: (x) => `Owner contributions and distributions in ${month(x)}`,
    note: "Ledger lines on the owner equity accounts.",
    back: ACCT_BACK, permissions: ["financials.read"], x: "month",
    columns: [building, { key: "post_date", label: "Posted" }, { key: "account", label: "Account" }, { key: "description", label: "Description" }, money("contributions", "Contributions"), money("distributions", "Distributions")],
    rows: (x, ids) => q(`
      select p.property_name, to_char(d.post_date, 'YYYY-MM-DD') as post_date, a.name as account, d.description,
        (case when a.account_class = 'owner_contribution' then -d.net_debit else 0 end)::float as contributions,
        (case when a.account_class = 'owner_distribution' then d.net_debit else 0 end)::float as distributions
      from silver.gl_detail d join silver.accounts a on a.org_id = d.org_id and a.account_id = d.account_id ${PROPERTY("d")}
      where a.account_class in ('owner_contribution', 'owner_distribution') and ${inScope("d.property_id")} and ${inMonth("d.post_date")}
      order by d.post_date`, ids, x),
  },
  "cash-moves": {
    title: (x) => `Operating cash in and out, ${month(x)}`,
    note: "Every transaction through the operating account. A transaction split across categories is listed under its largest.",
    back: { label: "Cash & reserves", href: "/cash" }, permissions: ["financials.read"], x: "month",
    columns: [building, { key: "post_date", label: "Date" }, { key: "party", label: "Paid to / from" }, { key: "description", label: "Description" }, { key: "category", label: "Category" }, money("amount", "Amount")],
    rows: async (x, ids) => (await cashMovements(ids, monthRange(x), null)).big,
  },
  jobs: {
    title: (x) => `Jobs finished in ${month(x)}`,
    note: "Click a row's building for the bills behind that job.",
    back: { label: "Jobs", href: "/jobs" }, permissions: ["maintenance.read"], x: "month",
    columns: [building, { key: "title", label: "Job" }, { key: "job_type", label: "Type" }, { key: "vendors", label: "Vendors" }, money("total", "Total")],
    rows: (x, ids) => q(`
      select property_name, title, job_type, vendors, total::float as total, job_key
      from gold.jobs_named where ${inScope("property_id")} and ${inMonth("coalesce(to_date, from_date)")}
        and coalesce(to_date, from_date) >= make_date((select value from app.settings where key = 'history_since_year')::int, 1, 1)
      order by total desc`, ids, x),
    rowHref: (r) => `/jobs/detail?key=${encodeURIComponent(String(r.job_key))}`,
  },
  parking: {
    title: (x) => `Parking income in ${month(x)}`,
    note: "Ledger lines on the parking income accounts.",
    back: { label: "Parking & add-ons", href: "/parking" }, permissions: ["rent.read"], x: "month",
    columns: [building, unit, { key: "post_date", label: "Posted" }, { key: "txn_type", label: "How" }, money("amount", "Amount")],
    rows: (x, ids) => q(`
      select p.property_name, u.unit_name, to_char(g.post_date, 'YYYY-MM-DD') as post_date, g.txn_type, (g.credit - g.debit)::float as amount
      from silver.gl_lines g join silver.accounts a on a.org_id = g.org_id and a.account_id = g.account_id
      join app.account_mapping m on m.org_id = a.org_id and m.account_number = a.number ${PROPERTY("g")} ${UNIT("g")}
      where m.role = 'parking_income' and ${inScope("g.property_id")} and g.month = ($2 || '-01')::date
      order by g.post_date`, ids, x),
  },
};

const cents = (v: number) => Math.round(v * 100) / 100;

/** The summed columns by building, most of the last summed column first (prepaid, for the rent ledger), then a total row. */
export function byBuilding(columns: DrillColumn[], rows: DrillRow[]): DrillRow[] {
  const sums = columns.filter((c) => c.sum);
  const blank = (name: string): DrillRow => ({ property_name: name, ...Object.fromEntries(sums.map((c) => [c.key, 0])) });
  const add = (to: DrillRow, from: DrillRow) => {
    for (const c of sums) to[c.key] = cents(Number(to[c.key]) + Number(from[c.key] ?? 0));
  };
  const buildings = new Map<string, DrillRow>();
  const total = blank("Total");
  for (const r of rows) {
    const name = String(r.property_name ?? "No building");
    const b = buildings.get(name) ?? blank(name);
    add(b, r);
    add(total, r);
    buildings.set(name, b);
  }
  const last = sums.at(-1)!.key;
  return [...buildings.values()].sort((a, b) => Number(b[last]) - Number(a[last]) || String(a.property_name).localeCompare(String(b.property_name))).concat({ ...total, rowid: "building-total" });
}
