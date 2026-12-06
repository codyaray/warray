import { inScope, sq } from "@/lib/scope";
import type { Monthly } from "./accountant";

const LAST_24_MONTHS = "(date_trunc('month', current_date) - interval '23 months')";

export async function propertyData(ids: number[] | null) {
  const [occupancy, collection, tiles, delinquency, delinquentUnits, expirations, woOpen, woMonthly, turns, byProperty, vacancyNow] = await Promise.all([
    sq<Monthly>(`
      select to_char(month,'YYYY-MM') as month, round(100.0 * sum(occupied_units) / sum(units), 1) physical, sum(units)::int units, sum(occupied_units)::int occupied
      from gold.occupancy_monthly where month >= ${LAST_24_MONTHS} and ${inScope('property_id')} group by month order by month`, ids),
    // Rent ledger rollup: scheduled (charged) rent vs payments, closed months only.
    sq<Monthly>(`
      select to_char(month,'YYYY-MM') as month, sum(scheduled) scheduled, sum(collected_in_month) collected_in_month,
        sum(collected_to_date) collected_to_date, sum(arrears_current) arrears_current, sum(balance_former_tenants) balance_former_tenants,
        round(100 * sum(collected_in_month) / nullif(sum(scheduled), 0), 1) pct_in_month,
        round(100 * sum(collected_to_date) / nullif(sum(scheduled), 0), 1) pct_to_date
      from gold.rent_collection_monthly
      where month >= ${LAST_24_MONTHS} and month < date_trunc('month', current_date) and ${inScope('property_id')}
      group by month order by month`, ids),
    sq<{
      units: number; occupied: number; vacant: number; notice: number; past_due_units: number; past_due: number; rent_sched: number;
      leases_60: number; mtm: number; open_wo: number; avg_age: number | null; urgent_open: number;
    }>(`
      select count(*)::int units, count(*) filter (where is_occupied)::int occupied,
        count(*) filter (where rent_roll_status ~ '^Vacant')::int vacant, count(*) filter (where rent_roll_status ~ '^Notice')::int notice,
        count(*) filter (where past_due > 0)::int past_due_units, coalesce(sum(past_due) filter (where past_due > 0), 0) past_due,
        coalesce(sum(rent) filter (where is_occupied), 0) rent_sched,
        count(*) filter (where lease_to between current_date and current_date + 60)::int leases_60,
        count(*) filter (where is_occupied and lease_to < current_date)::int mtm,
        (select count(*)::int from silver.work_orders where status in ('New','Assigned','Scheduled','Waiting','Work Done') and ${inScope('property_id')}) open_wo,
        (select round(avg(current_date - created_on), 1) from silver.work_orders where status in ('New','Assigned','Scheduled','Waiting','Work Done') and ${inScope('property_id')}) avg_age,
        (select count(*)::int from silver.work_orders where priority = 'Urgent' and status in ('New','Assigned','Scheduled','Waiting','Work Done') and ${inScope('property_id')}) urgent_open
      from silver.units where ${inScope('property_id')}`, ids),
    sq<{ bucket: string; amount: number }>(`
      select b.bucket, b.amount from (
        select '0–30 days' bucket, 1 o, sum(d0_30) amount from silver.receivables where ${inScope('property_id')} union all
        select '30–60 days', 2, sum(d30_60) from silver.receivables where ${inScope('property_id')} union all
        select '60–90 days', 3, sum(d60_90) from silver.receivables where ${inScope('property_id')} union all
        select '90+ days', 4, sum(d90_plus) from silver.receivables where ${inScope('property_id')}) b order by b.o`, ids),
    sq<{ property_name: string; unit_name: string; amount: number; oldest: number }>(`
      select u.property_name, u.unit_name, sum(r.amount_receivable) amount, max(current_date - r.posting_date) oldest
      from silver.receivables r join silver.units u using (unit_id) where ${inScope('r.property_id')} group by 1, 2 order by 3 desc limit 12`, ids),
    sq<Monthly>(`
      select to_char(date_trunc('month', lease_to),'YYYY-MM') as month, count(*)::int expiring, round(sum(rent))::int rent
      from silver.units where lease_to >= date_trunc('month', current_date) and lease_to < date_trunc('month', current_date) + interval '12 months' and ${inScope('property_id')}
      group by 1 order by 1`, ids),
    sq<{ status: string; n: number; avg_age: number }>(`
      select status, count(*)::int n, round(avg(current_date - created_on), 1) avg_age
      from silver.work_orders where status in ('New','Assigned','Scheduled','Waiting','Work Done') and ${inScope('property_id')} group by 1 order by 2 desc`, ids),
    sq<Monthly>(`
      select to_char(m,'YYYY-MM') as month,
        (select count(*)::int from silver.work_orders w where date_trunc('month', w.created_on) = m and ${inScope('w.property_id')}) opened,
        (select count(*)::int from silver.work_orders w where date_trunc('month', w.completed_on) = m and ${inScope('w.property_id')}) completed,
        (select round(avg(w.completed_on - w.created_on), 1) from silver.work_orders w where date_trunc('month', w.completed_on) = m and w.work_order_type = 'Resident' and ${inScope('w.property_id')}) resident_days_to_complete
      from generate_series(${LAST_24_MONTHS}, date_trunc('month', current_date), interval '1 month') m order by m`, ids),
    sq<Monthly>(`
      select to_char(date_trunc('month', turn_end_date),'YYYY-MM') as month, count(*)::int turns,
        round(avg(days_to_complete), 1) avg_days, round(avg(total_billed)) avg_cost
      from silver.unit_turns where turn_end_date >= ${LAST_24_MONTHS}::date and days_to_complete is not null and ${inScope('property_id')}
      group by 1 order by 1`, ids),
    sq<{ property_name: string; units: number; occupied: number; occ_pct: number; past_due: number; open_wo: number; leases_90: number }>(`
      select u.property_name, count(*)::int units, count(*) filter (where is_occupied)::int occupied,
        round(100.0 * count(*) filter (where is_occupied) / count(*), 1) occ_pct,
        coalesce(sum(past_due) filter (where past_due > 0), 0) past_due,
        (select count(*)::int from silver.work_orders w where w.property_id = u.property_id and w.status in ('New','Assigned','Scheduled','Waiting','Work Done')) open_wo,
        count(*) filter (where lease_to between current_date and current_date + 90)::int leases_90
      from silver.units u where ${inScope('u.property_id')} group by u.property_name, u.property_id order by occ_pct`, ids),
    sq<{ vacant_rent: number }>(`select coalesce(sum(market_rent) filter (where rent_roll_status ~ '^Vacant'), 0) vacant_rent from silver.units where ${inScope('property_id')}`, ids),
  ]);
  return { occupancy, collection, tiles: tiles[0], delinquency, delinquentUnits, expirations, woOpen, woMonthly, turns, byProperty, vacantRent: vacancyNow[0].vacant_rent };
}
