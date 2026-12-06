import { query } from "@/lib/db";
import { inScope, sq } from "@/lib/scope";

export async function homeData(ids: number[] | null) {
  const [facts, sync] = await Promise.all([
    sq<{
      units: number; occupied: number; open_wo: number; unpaid: number; leads30: number;
      noi_t12: number | null; delinquent: number;
    }>(`
      select (select count(*)::int from silver.units where ${inScope('property_id')}) units,
        (select count(*)::int from silver.units where is_occupied and ${inScope('property_id')}) occupied,
        (select count(*)::int from silver.work_orders where status in ('New','Assigned','Scheduled','Waiting','Work Done') and ${inScope('property_id')}) open_wo,
        (select coalesce(sum(unpaid),0) from silver.bills where unpaid > 0 and ${inScope('property_id')}) unpaid,
        (select count(*)::int from silver.leads where received_on >= current_date - 30 and ${inScope('property_id')}) leads30,
        (select sum(case when account_class in ('rent_income','other_income') then amount when account_class = 'operating_expense' then -amount else 0 end)
           from gold.pnl_monthly where month >= date_trunc('month', current_date) - interval '12 months' and month < date_trunc('month', current_date) and ${inScope('property_id')}) noi_t12,
        (select coalesce(sum(amount_receivable),0) from silver.receivables where ${inScope('property_id')}) delinquent`, ids),
    query<{ last_ok: string | null; runs: number; rows: number; failed: number }>(`
      select (select max(finished_at)::text from bronze.sync_runs where status = 'ok') last_ok,
             (select count(*)::int from bronze.sync_runs where status = 'ok') runs,
             (select count(*)::int from bronze.appfolio_report_rows) rows,
             (select count(*)::int from bronze.sync_runs where status = 'failed') failed`),
  ]);
  return { facts: facts[0], sync: sync[0] };
}
