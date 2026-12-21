import { query } from "@/lib/db";
import { inScope, sq } from "@/lib/scope";
import { parsePeriod, type Period } from "@/lib/period";
import type { Monthly } from "./accountant";

/**
 * Cash flow, cash basis:
 *   NOI  = revenue - operating expense
 *   cash flow after debt service  = NOI - mortgage interest - principal
 *   cash flow after distributions = cash flow after debt service - owner distributions
 * Owner contributions are shown beside it, not netted in. Capital spending booked to the balance sheet is not in these numbers.
 */
export async function cashFlowMonthly(ids: number[] | null) {
  return sq<Monthly>(`
    select to_char(month,'YYYY-MM') as month,
      coalesce(sum(amount) filter (where account_class in ('rent_income','other_income')), 0)
        - coalesce(sum(amount) filter (where account_class = 'operating_expense'), 0) as noi,
      coalesce(sum(amount) filter (where account_class = 'debt_interest'), 0) as interest,
      coalesce(sum(amount) filter (where account_class = 'debt_principal'), 0) as principal,
      coalesce(sum(amount) filter (where account_class = 'owner_distribution'), 0) as distributions,
      coalesce(sum(amount) filter (where account_class = 'owner_contribution'), 0) as contributions
    from gold.pnl_monthly
    where ${inScope("property_id")} and month >= date_trunc('month', current_date) - interval '24 months' and month < date_trunc('month', current_date)
    group by month order by month`, ids)
    .then((rows) => rows.map((r) => {
      const cfads = (r.noi as number) - (r.interest as number) - (r.principal as number);
      return { ...r, cfads, net_after_dist: cfads - (r.distributions as number) } as Monthly;
    }));
}

export type CashFlowRow = { id: string; name: string; noi: number; debt_service: number; cfads: number; distributions: number; contributions: number; net: number };

/** The same lines per property for a period. */
export async function cashFlowByProperty(ids: number[] | null, p: Period): Promise<CashFlowRow[]> {
  const rows = await query<{ property_id: number; property_name: string; noi: number; debt_service: number; distributions: number; contributions: number }>(`
    select pr.property_id, pr.property_name,
      coalesce(sum(m.amount) filter (where m.account_class in ('rent_income','other_income')), 0)
        - coalesce(sum(m.amount) filter (where m.account_class = 'operating_expense'), 0) noi,
      coalesce(sum(m.amount) filter (where m.account_class in ('debt_interest','debt_principal')), 0) debt_service,
      coalesce(sum(m.amount) filter (where m.account_class = 'owner_distribution'), 0) distributions,
      coalesce(sum(m.amount) filter (where m.account_class = 'owner_contribution'), 0) contributions
    from silver.properties pr
    left join gold.pnl_monthly m on m.property_id = pr.property_id and m.month >= $2::date and m.month < $3::date
    where ${inScope("pr.property_id")} group by 1, 2 order by 2`, [ids, p.from, p.to]);
  return rows.map((r) => ({
    id: `p:${r.property_id}`, name: r.property_name, noi: r.noi, debt_service: r.debt_service, cfads: r.noi - r.debt_service,
    distributions: r.distributions, contributions: r.contributions, net: r.noi - r.debt_service - r.distributions,
  }));
}

export type CashRow = {
  id: string; name: string; units: number; operating: number; reserves: number; escrow: number; deposit_cash: number; deposit_held: number; monthly_need: number; reserve_required: number;
};

/** Month-end balances per property at the end of the period, plus its average monthly cash need (operating expense and debt service) over the period. */
export async function cashByProperty(ids: number[] | null, p: Period = parsePeriod()): Promise<CashRow[]> {
  const rows = await query<{ property_id: number; property_name: string; units: number; operating: number; reserves: number; escrow: number; deposit_cash: number; deposit_held: number; monthly_need: number; reserve_required: number }>(`
    with latest as (select max(month) m from gold.cash_balance_monthly where month < $3::date),
    bal as (
      select c.property_id,
        sum(c.balance) filter (where c.role = 'operating_cash') operating, sum(c.balance) filter (where c.role = 'reserve_cash') reserves,
        sum(c.balance) filter (where c.role = 'escrow') escrow, sum(c.balance) filter (where c.role = 'deposit_cash') deposit_cash,
        sum(c.balance) filter (where c.role = 'deposit_liability') deposit_held
      from gold.cash_balance_monthly c, latest where c.month = latest.m group by 1),
    need as (
      select property_id, sum(amount) / $4::int monthly_need from gold.pnl_monthly
      where account_class in ('operating_expense','debt_interest','debt_principal')
        and month >= $2::date and month < $3::date group by 1)
    select pr.property_id, pr.property_name, pr.unit_count units, coalesce(b.operating, 0) operating, coalesce(b.reserves, 0) reserves,
      coalesce(b.escrow, 0) escrow, coalesce(b.deposit_cash, 0) deposit_cash, coalesce(b.deposit_held, 0) deposit_held, coalesce(n.monthly_need, 0) monthly_need, coalesce(pr.reserve_required, 0) reserve_required
    from silver.properties pr left join bal b using (property_id) left join need n using (property_id)
    where ${inScope("pr.property_id")} order by pr.property_name`, [ids, p.from, p.to, Math.max(p.months, 1)]);
  return rows.map((r) => ({ id: `p:${r.property_id}`, name: r.property_name, units: r.units, operating: r.operating, reserves: r.reserves, escrow: r.escrow, deposit_cash: r.deposit_cash, deposit_held: r.deposit_held, monthly_need: r.monthly_need, reserve_required: r.reserve_required }));
}

/** Month-end operating cash, reserves cash and lender escrow, for the scope. */
export async function cashSeries(ids: number[] | null) {
  return sq<Monthly>(`
    select to_char(month,'YYYY-MM') as month,
      sum(balance) filter (where role = 'operating_cash') operating, sum(balance) filter (where role = 'reserve_cash') reserves,
      sum(balance) filter (where role = 'escrow') escrow
    from gold.cash_balance_monthly where ${inScope("property_id")} and month >= date_trunc('month', current_date) - interval '24 months'
    group by month order by month`, ids);
}

// ---------------------------------------------------------------- why operating cash moved

const CATEGORY_SQL = `
  case a.account_class
    when 'rent_income' then 'Rent'
    when 'other_income' then 'Other income'
    when 'debt_interest' then 'Mortgage payment (interest, principal, escrow)'
    when 'debt_principal' then 'Mortgage payment (interest, principal, escrow)'
    when 'mortgage_escrow' then 'Mortgage payment (interest, principal, escrow)'
    when 'owner_distribution' then 'Owner distributions'
    when 'operating_expense' then case a.expense_group
      when 'repairs_and_maintenance' then 'Repairs & maintenance'
      when 'unit_turns' then 'Unit turns'
      when 'utilities' then 'Utilities'
      when 'insurance_and_taxes' then 'Insurance & property tax (paid directly)'
      when 'management_and_leasing' then 'Management & leasing'
      else 'Other operating' end
    else case
      when a.name ~* 'prepaid rent' then 'Rent'
      when a.name ~* 'security deposit' then 'Security deposits'
      when m.role = 'card_payable' then 'Repaying the management company card'
      when m.role in ('capital_asset', 'capital_other') or a.name ~* 'capital' then 'Capital improvements'
      else 'Transfers & other' end end`;

/** The mapping of account `a`, if it has one. */
const MAPPED = "app.account_mapping m on m.org_id = a.org_id and m.account_number = a.number";

/** Cash coming in and going out of the operating account(s), by what it paid for, in a period. */
export async function cashMovements(ids: number[] | null, p: { from: string; to: string }, limit: number | null = 40) {
  const params = [ids, p.from, p.to];
  const base = `
    with cash as (
      select g.txn_id, g.property_id from silver.gl_lines g join silver.accounts a using (account_id) join ${MAPPED}
      where m.role = 'operating_cash' and ${inScope("g.property_id")} and g.month >= $2::date and g.month < $3::date group by 1, 2),
    counter as (
      select c.txn_id, c.property_id, g.month, g.credit - g.debit as amt, ${CATEGORY_SQL} as category
      from cash c join silver.gl_lines g on g.txn_id = c.txn_id and g.property_id = c.property_id join silver.accounts a using (account_id) left join ${MAPPED}
      where m.role is distinct from 'operating_cash')`;
  const [byCategory, byMonth, big] = await Promise.all([
    query<{ category: string; cash_in: number; cash_out: number; net: number; txns: number }>(`${base}
      select category, coalesce(sum(amt) filter (where amt > 0), 0)::float cash_in, coalesce(-sum(amt) filter (where amt < 0), 0)::float cash_out,
             sum(amt)::float net, count(distinct txn_id)::int txns
      from counter group by 1 order by sum(amt)`, params),
    query<{ month: string; category: string; amt: number }>(`${base}
      select to_char(month, 'YYYY-MM') as month, category, sum(amt)::float amt from counter group by 1, 2 order by 1`, params),
    query<{ post_date: string; party: string | null; description: string | null; txn_type: string | null; property_name: string | null; category: string; amount: number }>(`${base},
      top as (
        select distinct on (c.txn_id, c.property_id) c.txn_id, c.property_id,
               c.category,
               sum(c.amt) over (partition by c.txn_id, c.property_id) as net
        from counter c order by c.txn_id, c.property_id, abs(c.amt) desc)
      select to_char(min(d.post_date), 'YYYY-MM-DD') post_date, min(d.party_name) party, min(d.description) description, min(d.txn_type) txn_type, pr.property_name,
             t.category, t.net::float as amount
      from top t join silver.gl_detail d on d.txn_id = t.txn_id and d.property_id = t.property_id
      join silver.accounts a on a.account_id = d.account_id join ${MAPPED} and m.role = 'operating_cash'
      left join silver.properties pr on pr.property_id = t.property_id
      group by t.txn_id, t.property_id, t.category, t.net, pr.property_name
      order by abs(t.net) desc limit $4::int`, [...params, limit]),
  ]);
  return { byCategory, byMonth, big };
}

/** The lender-escrow account(s) by year: what went in, what was released, and the running balance. */
export async function escrowHistory(ids: number[] | null) {
  return sq<{ year: string; deposits: number; releases: number; balance: number; last_release: string | null }>(`
    with y as (
      select to_char(g.month, 'YYYY') as year, sum(g.debit)::float as deposits, sum(g.credit)::float as releases,
             max(g.post_date) filter (where g.credit > 0) as last_release
      from silver.gl_lines g join silver.accounts a using (account_id) join ${MAPPED}
      where m.role = 'escrow' and ${inScope("g.property_id")} group by 1)
    select year, deposits, releases, sum(deposits - releases) over (order by year)::float as balance, to_char(last_release, 'YYYY-MM-DD') as last_release
    from y order by year`, ids);
}
