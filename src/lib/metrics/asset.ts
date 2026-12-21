import { query } from "@/lib/db";
import { inScope, sq } from "@/lib/scope";
import type { Period } from "@/lib/period";
import type { Monthly } from "./accountant";

// Closed months only: the current month is partial on a cash-basis ledger.
const CLOSED = "month < date_trunc('month', current_date)";
const LAST_24 = "month >= date_trunc('month', current_date) - interval '24 months'";

export async function assetData(ids: number[] | null, period: Period) {
  const [perf, gpr, budget, loans, tiles, byProperty, units] = await Promise.all([
    // Monthly P&L with trailing-12-month windows computed over every closed month, then trimmed.
    sq<Monthly>(`
      with m as (
        select month,
          coalesce(sum(amount) filter (where account_class in ('rent_income','other_income')), 0) revenue,
          coalesce(sum(amount) filter (where account_class = 'rent_income'), 0) rent,
          coalesce(sum(amount) filter (where account_class = 'operating_expense'), 0) opex,
          coalesce(sum(amount) filter (where account_class = 'debt_interest'), 0) interest,
          coalesce(sum(amount) filter (where account_class = 'debt_principal'), 0) principal,
          coalesce(sum(amount) filter (where account_class = 'owner_distribution'), 0) distributions,
          coalesce(sum(amount) filter (where account_class = 'owner_contribution'), 0) contributions
        from gold.pnl_monthly where ${CLOSED} and ${inScope('property_id')} group by month),
      w as (
        select *, revenue - opex noi, revenue - opex - interest - principal cash_flow,
          sum(revenue - opex) over (order by month rows 11 preceding) t12_noi,
          sum(revenue) over (order by month rows 11 preceding) t12_rev,
          sum(opex) over (order by month rows 11 preceding) t12_opex,
          sum(interest + principal) over (order by month rows 11 preceding) t12_ds,
          sum(distributions) over (order by month rows 11 preceding) t12_dist,
          sum(revenue - opex) over (order by month rows 2 preceding) t3_noi,
          sum(interest + principal) over (order by month rows 2 preceding) t3_ds,
          count(*) over (order by month rows 11 preceding) n,
          count(*) over (order by month rows 2 preceding) n3
        from m)
      select to_char(month,'YYYY-MM') as month, revenue, rent, opex, interest, principal, distributions, contributions, noi, cash_flow,
        round(100 * (revenue - opex) / nullif(revenue, 0), 1) noi_margin,
        round(100 * opex / nullif(revenue, 0), 1) opex_ratio,
        case when n = 12 then round(100 * t12_opex / nullif(t12_rev, 0), 1) end t12_opex_ratio,
        case when n = 12 then round(100 * t12_noi / nullif(t12_rev, 0), 1) end t12_noi_margin,
        case when n = 12 then t12_noi end t12_noi,
        case when n = 12 and t12_ds > 0 then round(t12_noi / t12_ds, 2) end t12_dscr,
        case when n3 = 3 then t3_noi * 4 end r3_noi_annual,
        case when n3 = 3 and t3_ds > 0 then round(t3_noi / t3_ds, 2) end r3_dscr,
        case when n = 12 then t12_ds end t12_ds, case when n = 12 then t12_dist end t12_dist
      from w where ${LAST_24} order by month`, ids),
    // Rent collected vs gross potential rent (market rent of every unit that existed that month).
    // Market rent is today's, applied to history: AppFolio does not return market-rent history.
    sq<Monthly>(`
      select to_char(m,'YYYY-MM') as month,
        (select sum(market_rent) from silver.units u where u.created_on <= (m + interval '1 month - 1 day')::date and ${inScope('u.property_id')}) gpr,
        (select coalesce(sum(amount),0) from gold.pnl_monthly p where p.month = m and p.account_class = 'rent_income' and ${inScope('p.property_id')}) collected
      from generate_series(date_trunc('month', current_date) - interval '24 months', date_trunc('month', current_date) - interval '1 month', interval '1 month') m
      order by m`, ids),
    // AppFolio's budget comparison is portfolio-level only: it cannot be narrowed to a property.
    ids !== null ? Promise.resolve([] as Monthly[]) : query<Monthly>(`
      select substr(month_start,1,7) as month,
        sum(actual) filter (where line = 'Total Operating Income') income_actual, sum(budget) filter (where line = 'Total Operating Income') income_budget,
        sum(actual) filter (where line = 'Total Operating Expense') expense_actual, sum(budget) filter (where line = 'Total Operating Expense') expense_budget
      from silver.budget_monthly where month_start::date >= date_trunc('month', current_date) - interval '12 months' and month_start::date < date_trunc('month', current_date)
      group by 1 order by 1`),
    sq<{ property_name: string; lender: string; interest_rate: number; maturity_date: string; months_left: number }>(`
      select p.property_name, l.lender, l.interest_rate, l.maturity_date,
        (extract(year from age(l.maturity_date, current_date)) * 12 + extract(month from age(l.maturity_date, current_date)))::int months_left
      from silver.loans l left join silver.properties p using (property_id) where ${inScope('l.property_id')} order by l.maturity_date`, ids),
    sq<{ units: number; occupied: number; market_rent: number; actual_rent: number; loss_to_lease: number; loss_to_lease_pct: number | null; sqft: number }>(`
      select count(*)::int units, count(*) filter (where is_occupied)::int occupied,
        sum(market_rent) market_rent, sum(rent) filter (where is_occupied) actual_rent,
        sum(market_rent - rent) filter (where is_occupied) loss_to_lease,
        round(100 * sum(market_rent - rent) filter (where is_occupied) / nullif(sum(market_rent) filter (where is_occupied), 0), 1) loss_to_lease_pct,
        sum(sqft) sqft
      from silver.units where ${inScope('property_id')}`, ids),
    // The chosen period by property, for comparison.
    query<{ property_id: number; property_name: string; units: number; revenue: number; opex: number; noi: number; noi_per_unit: number; opex_per_unit: number; opex_ratio: number | null }>(`
      select pr.property_id, pr.property_name, pr.unit_count units, sum(p.amount) filter (where p.account_class in ('rent_income','other_income')) revenue,
        sum(p.amount) filter (where p.account_class = 'operating_expense') opex,
        sum(case when p.account_class in ('rent_income','other_income') then p.amount when p.account_class = 'operating_expense' then -p.amount else 0 end) noi,
        round(sum(case when p.account_class in ('rent_income','other_income') then p.amount when p.account_class = 'operating_expense' then -p.amount else 0 end) / pr.unit_count) noi_per_unit,
        round(sum(p.amount) filter (where p.account_class = 'operating_expense') / pr.unit_count) opex_per_unit,
        round(100 * sum(p.amount) filter (where p.account_class = 'operating_expense') / nullif(sum(p.amount) filter (where p.account_class in ('rent_income','other_income')), 0), 1) opex_ratio
      from gold.pnl_monthly p join silver.properties pr using (property_id)
      where p.month >= $2::date and p.month < $3::date and ${inScope('p.property_id')}
      group by pr.property_id, pr.property_name, pr.unit_count order by noi desc`, [ids, period.from, period.to]),
    sq<{ units: number }>(`select count(*)::int units from silver.units where ${inScope('property_id')}`, ids),
  ]);
  return { perf, gpr, budget, loans, tiles: tiles[0], byProperty, units: units[0].units };
}
