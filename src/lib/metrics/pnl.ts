import { query } from "@/lib/db";
import { inScope, sq } from "@/lib/scope";
import type { Period } from "@/lib/period";
import type { PnlView } from "@/lib/pnl-view";
import type { Monthly } from "./accountant";

export const GROUP_LABELS: Record<string, string> = {
  repairs_and_maintenance: "Repairs & maintenance",
  unit_turns: "Unit turns",
  utilities: "Utilities",
  insurance_and_taxes: "Insurance & property tax",
  management_and_leasing: "Management & leasing",
  professional_and_admin: "Professional & admin",
  other_operating: "Other operating",
};
export const GROUP_KEYS = Object.keys(GROUP_LABELS);

const P = (ids: number[] | null, p: Period) => [ids, p.from, p.to];
const PERIOD = "month >= $2::date and month < $3::date";

/** Operating expense by month and property, grouped the way the view asks. Both sum to the same total. */
const OPEX: Record<PnlView, string> = {
  category: "(select month, property_id, expense_group as grp, amount from gold.pnl_monthly where account_class = 'operating_expense') o",
  cost: "(select date_trunc('month', post_date)::date as month, property_id, cost_type as grp, amount from gold.cost_lines where account_class = 'operating_expense') o",
};

export type PnlLine = { account_class: string; grp: string; amount: number };

/** The profit and loss lines for the scope and period, plus the units they cover. */
export async function pnlSummary(ids: number[] | null, p: Period) {
  const [lines, units] = await Promise.all([
    query<PnlLine>(`
      select account_class, coalesce(expense_group, '') as grp, sum(amount) amount from gold.pnl_monthly
      where ${inScope("property_id")} and ${PERIOD}
        and account_class in ('rent_income','other_income','operating_expense','debt_interest','debt_principal','owner_distribution','owner_contribution')
      group by 1, 2`, P(ids, p)),
    sq<{ units: number }>(`select coalesce(sum(unit_count), 0)::int units from silver.properties where ${inScope("property_id")}`, ids),
  ]);
  return { lines, units: units[0].units };
}

export type EntityRow = { id: string; name: string; parent: string | null; units: number; revenue: number; opex: number };

/** Revenue and operating expense per portfolio and per property, in the scope and period. */
export async function pnlEntities(ids: number[] | null, p: Period) {
  const props = await query<{ property_id: number; property_name: string; portfolio_id: number | null; portfolio_name: string | null; units: number; revenue: number; opex: number }>(`
    select pr.property_id, pr.property_name, pr.portfolio_id, pr.portfolio_name, pr.unit_count units,
      coalesce(sum(p.amount) filter (where p.account_class in ('rent_income','other_income')), 0) revenue,
      coalesce(sum(p.amount) filter (where p.account_class = 'operating_expense'), 0) opex
    from silver.properties pr
    left join gold.pnl_monthly p on p.property_id = pr.property_id and p.month >= $2::date and p.month < $3::date
    where ${inScope("pr.property_id")}
    group by 1, 2, 3, 4, 5 order by pr.property_name`, P(ids, p));
  const properties: EntityRow[] = props.map((r) => ({ id: `p:${r.property_id}`, name: r.property_name, parent: r.portfolio_name, units: r.units, revenue: r.revenue, opex: r.opex }));
  const byPortfolio = new Map<number, EntityRow>();
  for (const r of props) {
    if (r.portfolio_id === null) continue;
    const g = byPortfolio.get(r.portfolio_id) ?? { id: `g:${r.portfolio_id}`, name: r.portfolio_name ?? `Portfolio ${r.portfolio_id}`, parent: null, units: 0, revenue: 0, opex: 0 };
    g.units += r.units; g.revenue += r.revenue; g.opex += r.opex;
    byPortfolio.set(r.portfolio_id, g);
  }
  return { properties, portfolios: [...byPortfolio.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

/** Operating expense per group in the scope and period, biggest first. */
export async function opexByGroup(ids: number[] | null, p: Period, view: PnlView) {
  return query<{ grp: string; amount: number }>(`
    select grp, sum(amount) amount from ${OPEX[view]} where ${inScope("property_id")} and ${PERIOD}
    group by 1 having sum(amount) <> 0 order by 2 desc`, P(ids, p));
}

/** Operating expense per group and job type. Lines that paid no job come back as 'none'. */
export async function opexByJobType(ids: number[] | null, p: Period, view: PnlView) {
  const grp = view === "cost" ? "cost_type" : "expense_group";
  return query<{ grp: string; job_type: string; amount: number }>(`
    select ${grp} as grp, coalesce(job_type, 'none') as job_type, sum(amount) amount from gold.cost_lines_tagged
    where account_class = 'operating_expense' and ${inScope("property_id")} and post_date >= $2::date and post_date < $3::date
    group by 1, 2 having sum(amount) <> 0`, P(ids, p));
}

/** Monthly revenue and operating expense by group, last 24 closed months. */
export async function opexTrend(ids: number[] | null, view: PnlView) {
  const rows = await sq<{ month: string; grp: string; amount: number; revenue: number }>(`
    select to_char(month,'YYYY-MM') as month, coalesce(grp, '') as grp, sum(amount) amount, 0 revenue
    from ${OPEX[view]} where ${inScope("property_id")}
      and month >= date_trunc('month', current_date) - interval '24 months' and month < date_trunc('month', current_date)
    group by 1, 2
    union all
    select to_char(month,'YYYY-MM'), '', 0, sum(amount)
    from gold.pnl_monthly where account_class in ('rent_income','other_income') and ${inScope("property_id")}
      and month >= date_trunc('month', current_date) - interval '24 months' and month < date_trunc('month', current_date)
    group by 1 order by 1`, ids);
  const byMonth = new Map<string, Monthly>();
  for (const r of rows) {
    const m = byMonth.get(r.month) ?? { month: r.month, revenue: 0, opex: 0, ...Object.fromEntries(GROUP_KEYS.map((k) => [k, 0])) } as Monthly;
    if (r.grp) { m[r.grp] = ((m[r.grp] as number) ?? 0) + r.amount; m.opex = (m.opex as number) + r.amount; }
    else m.revenue = (m.revenue as number) + r.revenue;
    byMonth.set(r.month, m);
  }
  return [...byMonth.values()].map((m) => ({ ...m, opex_ratio: (m.revenue as number) > 0 ? Math.round((1000 * (m.opex as number)) / (m.revenue as number)) / 10 : null })) as Monthly[];
}

export type Driver = { grp: string; ent: number; peer: number; entUnits: number; peerUnits: number };

/** Operating expense by group for an entity (one or more properties) against all the other properties. */
export async function drivers(entityIds: number[], p: Period, view: PnlView) {
  const [rows, rev] = await Promise.all([
    query<{ grp: string; ent_amt: number; peer_amt: number; ent_units: number; peer_units: number }>(`
      with amt as (
        select o.grp,
          sum(o.amount) filter (where o.property_id = any($1::bigint[])) ent_amt,
          sum(o.amount) filter (where not (o.property_id = any($1::bigint[]))) peer_amt
        from ${OPEX[view]} where o.month >= $2::date and o.month < $3::date group by 1),
      u as (select sum(unit_count) filter (where property_id = any($1::bigint[])) ent_units,
                   sum(unit_count) filter (where not (property_id = any($1::bigint[]))) peer_units from silver.properties)
      select amt.grp, coalesce(ent_amt, 0) ent_amt, coalesce(peer_amt, 0) peer_amt, u.ent_units, u.peer_units from amt cross join u`, [entityIds, p.from, p.to]),
    query<{ ent_rev: number; peer_rev: number }>(`
      select coalesce(sum(amount) filter (where property_id = any($1::bigint[])), 0) ent_rev,
             coalesce(sum(amount) filter (where not (property_id = any($1::bigint[]))), 0) peer_rev
      from gold.pnl_monthly where account_class in ('rent_income','other_income') and month >= $2::date and month < $3::date`, [entityIds, p.from, p.to]),
  ]);
  const d: Driver[] = rows.map((r) => ({ grp: r.grp, ent: r.ent_amt, peer: r.peer_amt, entUnits: r.ent_units, peerUnits: r.peer_units }));
  return { drivers: d, entRevenue: rev[0].ent_rev, peerRevenue: rev[0].peer_rev, entUnits: rows[0]?.ent_units ?? 0, peerUnits: rows[0]?.peer_units ?? 0 };
}

/** The accounts inside one expense group, entity vs the other properties. */
export async function groupAccounts(entityIds: number[], group: string, p: Period) {
  return query<{ account_name: string; ent_amt: number; peer_amt: number }>(`
    select account_name,
      coalesce(sum(amount) filter (where property_id = any($1::bigint[])), 0) ent_amt,
      coalesce(sum(amount) filter (where not (property_id = any($1::bigint[]))), 0) peer_amt
    from gold.pnl_monthly where account_class = 'operating_expense' and expense_group = $4 and month >= $2::date and month < $3::date
    group by 1 order by 2 desc`, [entityIds, p.from, p.to, group]);
}

/** Month by month: the entity's spend in the group vs what it would spend at the other properties' rate per unit. */
export async function groupTrend(entityIds: number[], group: string) {
  return query<Monthly>(`
    with u as (select sum(unit_count) filter (where property_id = any($1::bigint[])) eu,
                      sum(unit_count) filter (where not (property_id = any($1::bigint[]))) pu from silver.properties)
    select to_char(month,'YYYY-MM') as month,
      coalesce(sum(amount) filter (where property_id = any($1::bigint[])), 0) actual,
      round(coalesce(sum(amount) filter (where not (property_id = any($1::bigint[]))), 0) / nullif(u.pu, 0) * u.eu) at_peer_rate
    from gold.pnl_monthly, u
    where account_class = 'operating_expense' and expense_group = $2
      and month >= date_trunc('month', current_date) - interval '24 months' and month < date_trunc('month', current_date)
    group by month, u.pu, u.eu order by month`, [entityIds, group]);
}

/** The biggest bill lines in the group for the entity and period (vendor and amount; no tenant data). */
export async function groupBills(entityIds: number[], group: string, p: Period) {
  return query<{ bill_date: string; payee_name: string; account_name: string; property_name: string; amount: number }>(`
    select b.bill_date::text, b.payee_name, b.account_name, pr.property_name, coalesce(b.paid, 0) + coalesce(b.unpaid, 0) amount
    from silver.bills b
    join silver.properties pr using (property_id)
    join silver.accounts a on trim(a.name) = trim(b.account_name) and a.expense_group = $4
    where b.property_id = any($1::bigint[]) and b.bill_date >= $2::date and b.bill_date < $3::date
    order by amount desc limit 15`, [entityIds, p.from, p.to, group]);
}

export type FixedCostRow = { property_id: number; property_name: string; units: number; tax: number; insurance: number; interest: number; principal: number; revenue: number };

/** Property tax, insurance and mortgage payments by building for a period: the biggest fixed costs. */
export async function fixedCosts(ids: number[] | null, p: Period) {
  const [rows, last] = await Promise.all([
    query<FixedCostRow>(`
      select pr.property_id, pr.property_name, pr.unit_count units,
        coalesce(sum(m.amount) filter (where m.account_name = 'Property Tax'), 0) tax,
        coalesce(sum(m.amount) filter (where m.account_name = 'Property Insurance'), 0) insurance,
        coalesce(sum(m.amount) filter (where m.account_class = 'debt_interest'), 0) interest,
        coalesce(sum(m.amount) filter (where m.account_class = 'debt_principal'), 0) principal,
        coalesce(sum(m.amount) filter (where m.account_class in ('rent_income','other_income')), 0) revenue
      from silver.properties pr left join gold.pnl_monthly m on m.property_id = pr.property_id and m.month >= $2::date and m.month < $3::date
      where ${inScope("pr.property_id")} group by 1, 2, 3 order by 2`, [ids, p.from, p.to]),
    query<{ last_tax: string | null }>(`select max(month)::text last_tax from gold.pnl_monthly where account_name = 'Property Tax' and amount <> 0`),
  ]);
  return { rows, lastTax: last[0].last_tax };
}

/** Spend in one expense group, by account and property, for the pivot table. */
export async function groupPivot(ids: number[] | null, group: string, p: Period) {
  return query<{ account_name: string; property_id: number; property_name: string; amount: number }>(`
    select m.account_name, pr.property_id, pr.property_name, sum(m.amount) amount
    from gold.pnl_monthly m join silver.properties pr using (property_id)
    where m.account_class = 'operating_expense' and m.expense_group = $4 and ${inScope("m.property_id")}
      and m.month >= $2::date and m.month < $3::date
    group by 1, 2, 3 having sum(m.amount) <> 0`, [ids, p.from, p.to, group]);
}

/** Who was paid: vendors on the bill lines for a group (or one account in it), by building. */
export async function groupVendors(ids: number[] | null, group: string, p: Period, account: string | null) {
  return query<{ payee_name: string; property_name: string; bills: number; amount: number }>(`
    select b.payee_name, pr.property_name, count(*)::int bills, round(sum(coalesce(b.paid, 0) + coalesce(b.unpaid, 0))) amount
    from silver.bills b
    join silver.properties pr using (property_id)
    join silver.accounts a on trim(a.name) = trim(b.account_name) and a.expense_group = $4
    where ${inScope("b.property_id")} and b.bill_date >= $2::date and b.bill_date < $3::date and ($5::text is null or trim(b.account_name) = $5)
    group by 1, 2 having sum(coalesce(b.paid, 0) + coalesce(b.unpaid, 0)) <> 0`, [ids, p.from, p.to, group, account]);
}

export type EntryRow = { post_date: string; txn_type: string; party_name: string | null; description: string | null; remarks: string | null; property_name: string; amount: number };

/**
 * The ledger lines behind a category (or one account in it) for the scope and period: how each was booked, who it was
 * paid to and what it says. Vendor bills cover only part of the spend; allocations and reimbursements arrive as journal
 * entries with no vendor, so this reads the ledger itself.
 */
export async function groupEntries(ids: number[] | null, group: string, p: Period, account: string | null) {
  return query<EntryRow>(`
    select d.post_date::text, d.txn_type, d.party_name, d.description, d.remarks, pr.property_name, d.net_debit amount
    from silver.gl_detail d
    join silver.accounts a using (account_id)
    join silver.properties pr using (property_id)
    where a.account_class = 'operating_expense' and a.expense_group = $4 and ($5::text is null or trim(a.name) = $5)
      and ${inScope("d.property_id")} and d.post_date >= $2::date and d.post_date < $3::date`, [ids, p.from, p.to, group, account]);
}

const SOURCE_LABEL: Record<string, string> = { JE: "Journal entries (allocations, reimbursements, no vendor)", CheckSend: "Vendor checks", eCheck: "Vendor eChecks", Bill: "Vendor bills" };
export const sourceLabel = (t: string) => SOURCE_LABEL[t] ?? t;

/** Group the entries by how they were booked, and the journal entries by what they say. */
export function summariseEntries(rows: EntryRow[]) {
  const bySource = new Map<string, { source: string; lines: number; amount: number }>();
  const byText = new Map<string, { text: string; lines: number; amount: number; first: string; last: string }>();
  for (const r of rows) {
    const src = sourceLabel(r.txn_type);
    const a = bySource.get(src) ?? { source: src, lines: 0, amount: 0 };
    a.lines += 1; a.amount += r.amount; bySource.set(src, a);
    const raw = (r.description ?? r.remarks ?? r.party_name ?? "(no description)").trim();
    // Group repeats of the same wording: lower case, digits and dates collapsed.
    const text = raw.toLowerCase().replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?/g, "").replace(/[#$]?\d[\d,.]*/g, "#").replace(/\s+/g, " ").trim() || "(no description)";
    const key = `${r.txn_type}|${text}`;
    const t = byText.get(key) ?? { text: `${raw.length > 90 ? raw.slice(0, 87) + "…" : raw}`, lines: 0, amount: 0, first: r.post_date, last: r.post_date };
    t.lines += 1; t.amount += r.amount; if (r.post_date < t.first) t.first = r.post_date; if (r.post_date > t.last) t.last = r.post_date;
    byText.set(key, t);
  }
  return {
    bySource: [...bySource.values()].sort((a, b) => b.amount - a.amount),
    byText: [...byText.values()].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 14),
    biggest: [...rows].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 15),
  };
}
