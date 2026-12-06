import { inScope, sq } from "@/lib/scope";

// Rules, not models. Each finds a pattern a person would want to look at, and says why it was flagged.

export type ExpenseIncrease = {
  property_id: number; property_name: string; account_name: string; expense_group: string;
  recent: number; base: number; change_pct: number | null; extra_per_year: number; utility: boolean;
};

/**
 * Accounts whose spend per month over the last 3 closed months is well above the 12 months before.
 * Flagged by the thresholds in app.settings (expense_increase_*).
 */
export async function expenseIncreases(ids: number[] | null) {
  return sq<ExpenseIncrease>(`
    with m as (
      select property_id, account_name, expense_group, month, sum(amount) amt from gold.pnl_monthly
      where account_class = 'operating_expense' and ${inScope("property_id")}
        and month >= date_trunc('month', current_date) - interval '15 months' and month < date_trunc('month', current_date)
      group by 1, 2, 3, 4),
    s as (
      select property_id, account_name, expense_group,
        coalesce(sum(amt) filter (where month >= date_trunc('month', current_date) - interval '3 months'), 0) / 3 recent,
        coalesce(sum(amt) filter (where month < date_trunc('month', current_date) - interval '3 months'), 0) / 12 base
      from m group by 1, 2, 3)
    select s.property_id, pr.property_name, s.account_name, s.expense_group, round(s.recent) recent, round(s.base) base,
      case when s.base > 0 then round(100 * (s.recent - s.base) / s.base) end change_pct,
      round((s.recent - s.base) * 12) extra_per_year,
      s.account_name ~* '^(water|gas|electricity|garbage|utilities)' as utility
    from s join silver.properties pr using (property_id)
    where (s.base > 0 and s.recent >= (select value from app.settings where key = 'expense_increase_ratio') * s.base and s.recent - s.base >= (select value from app.settings where key = 'expense_increase_min_monthly')) or (s.base = 0 and s.recent >= (select value from app.settings where key = 'expense_new_account_min_monthly'))
    order by s.recent - s.base desc limit 15`, ids);
}

export type RepeatUnit = { property_name: string; unit_name: string; requests: number; top_issue: string | null; last_request: string; same_tenant: boolean };

/** Units with the most resident maintenance requests in the last 12 months (units only, no tenant names). */
export async function repeatUnits(ids: number[] | null) {
  return sq<RepeatUnit>(`
    with w as (
      select * from silver.work_orders where work_order_type = 'Resident' and created_on >= current_date - 365
        and status <> 'Canceled' and ${inScope("property_id")}),
    u as (
      select unit_id, count(*)::int requests, max(created_on)::text last_request,
        (array_agg(issue order by issue) filter (where issue is not null and issue not like 'Other%'))[1] any_issue,
        count(distinct occupancy_id) tenancies
      from w where unit_id is not null group by unit_id having count(*) >= (select value from app.settings where key = 'repeat_request_min')),
    top as (
      select distinct on (unit_id) unit_id, issue from (
        select unit_id, issue, count(*) c from w where issue is not null and issue not like 'Other%' and unit_id is not null group by 1, 2) x order by unit_id, c desc)
    select p.property_name, un.unit_name, u.requests, top.issue as top_issue, u.last_request, (u.tenancies <= 1) as same_tenant
    from u join silver.units un using (unit_id) join silver.properties p on p.property_id = un.property_id left join top using (unit_id)
    order by u.requests desc limit 15`, ids);
}

export type BuildingRate = { property_name: string; units: number; requests: number; per_unit: number; vs_avg: number | null };

/** Resident requests per unit by building over 12 months, against the average of all buildings. */
export async function buildingRates(ids: number[] | null) {
  const rows = await sq<{ property_name: string; units: number; requests: number }>(`
    select p.property_name, p.unit_count units,
      (select count(*)::int from silver.work_orders w where w.property_id = p.property_id and w.work_order_type = 'Resident'
         and w.created_on >= current_date - 365 and w.status <> 'Canceled') requests
    from silver.properties p where ${inScope("p.property_id")} order by 1`, ids);
  const tot = rows.reduce((t, r) => ({ u: t.u + r.units, q: t.q + r.requests }), { u: 0, q: 0 });
  const avg = tot.u ? tot.q / tot.u : 0;
  return rows.map((r) => ({ ...r, per_unit: r.units ? r.requests / r.units : 0, vs_avg: avg ? (r.units ? r.requests / r.units : 0) / avg : null }))
    .sort((a, b) => b.per_unit - a.per_unit) as BuildingRate[];
}

export type RecurringIssue = { property_name: string; system: string; requests: number; units_affected: number; issues: string; first: string; last: string };

/** Building systems that keep generating requests, grouped from the issue text. */
export async function recurringIssues(ids: number[] | null) {
  return sq<RecurringIssue>(`
    with w as (
      select p.property_name, w.unit_id, w.created_on, w.issue,
        case
          when w.issue ~* 'ceiling|roof|window leak|water damage' then 'Roof & envelope'
          when w.issue ~* 'heater|heat|boiler|radiator|furnace|thermostat' then 'Heating'
          when w.issue ~* 'drain|pipe|sink|toilet|faucet|shower|tub|water' then 'Plumbing'
          when w.issue ~* 'electric|outlet|lighting|light|breaker|smoke|alarm' then 'Electrical & life safety'
          when w.issue ~* 'door|window|lock|key' then 'Doors & windows'
          when w.issue ~* 'fridge|stove|oven|dryer|washer|dishwasher|range' then 'Appliances'
          when w.issue ~* 'rats|mice|pest|roach|bed bug' then 'Pests'
          when w.issue ~* 'floor' then 'Flooring'
        end system
      from silver.work_orders w join silver.properties p using (property_id)
      where w.created_on >= current_date - 730 and w.status <> 'Canceled' and w.issue is not null and ${inScope("w.property_id")})
    select property_name, system, count(*)::int requests, count(distinct unit_id)::int units_affected,
      string_agg(distinct issue, ', ') issues, min(created_on)::text first, max(created_on)::text last
    from w where system is not null group by property_name, system
    having count(*) >= (select value from app.settings where key = 'repeat_system_min_requests') and count(distinct to_char(created_on, 'YYYY-MM')) >= (select value from app.settings where key = 'repeat_system_min_months')
    order by count(*) desc limit 14`, ids);
}

export type CapexCandidate = { property_id: number; property_name: string; account_name: string; repairs: number; months: number; total: number; first: string; last: string };

/** Specific repair accounts (plumbing, HVAC, roof, electrical, flooring...) billed again and again at one building over 24 months. */
export async function capexCandidates(ids: number[] | null) {
  return sq<CapexCandidate>(`
    select b.property_id, p.property_name, trim(b.account_name) account_name, count(*)::int repairs,
      count(distinct to_char(b.bill_date, 'YYYY-MM'))::int months, round(sum(coalesce(b.paid, 0) + coalesce(b.unpaid, 0))) total,
      min(b.bill_date)::text first, max(b.bill_date)::text last
    from silver.bills b join silver.properties p using (property_id)
    where b.bill_date >= current_date - 730 and ${inScope("b.property_id")}
      and trim(b.account_name) in ('Plumbing','HVAC (Heat, Ventilation, Air)','Roof Repair','Electric Work','Flooring/Carpeting','Painting','Elevator','Appliances','Porch','Window/Door Material','Maintenance')
    group by 1, 2, 3 having count(*) >= (select value from app.settings where key = 'capex_repeat_min_bills') and sum(coalesce(b.paid, 0) + coalesce(b.unpaid, 0)) >= (select value from app.settings where key = 'capex_repeat_min_total')
    order by total desc limit 14`, ids);
}
