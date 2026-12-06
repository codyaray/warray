import { query } from "@/lib/db";
import { inScope, sq } from "@/lib/scope";

export type Coverage = { dataset: string; total: number; since_2025: number; first_date: string | null; last_date: string | null; note: string };

export async function coverageData(ids: number[] | null) {
  const sc = inScope("property_id");
  const [datasets, byYear, system] = await Promise.all([
    sq<Coverage>(`
      select * from (
        select 1 o, 'General-ledger lines' dataset, count(*)::int total, count(*) filter (where post_date >= '2025-01-01')::int since_2025, min(post_date)::text first_date, max(post_date)::text last_date,
               'Every debit and credit, cash basis' note from silver.gl_lines where ${sc}
        union all select 2, 'Rent ledger (ledger-months)', count(*)::int, count(*) filter (where month >= '2025-01-01')::int, min(month)::text, max(month)::text,
               'One row per tenant ledger per month' from gold.rent_ledger where ${sc}
        union all select 3, 'Tenancies (by move-in)', count(*)::int, count(*) filter (where move_in >= '2025-01-01')::int, min(move_in)::text, max(move_in)::text,
               'Past and current, for occupancy history' from silver.occupancies where ${sc}
        union all select 4, 'Work orders (by created)', count(*)::int, count(*) filter (where created_on >= '2025-01-01')::int, min(created_on)::text, max(created_on)::text,
               'All statuses, including completed' from silver.work_orders where ${sc}
        union all select 5, 'Bill lines (by bill date)', count(*)::int, count(*) filter (where bill_date >= '2025-01-01')::int, min(bill_date)::text, max(bill_date)::text,
               'Vendor bills and payments' from silver.bills where ${sc}
        union all select 6, 'Unit turns (by move-out)', count(*)::int, count(*) filter (where move_out_date >= '2025-01-01')::int, min(move_out_date)::text, max(move_out_date)::text,
               'Includes turns scheduled ahead' from silver.unit_turns where ${sc}
        union all select 7, 'Leads (by received)', count(*)::int, count(*) filter (where received_on >= '2025-01-01')::int, min(received_on)::text, max(received_on)::text,
               'AppFolio returns only about the last month' from silver.leads where ${sc}
        union all select 8, 'Rental applications (by received)', count(*)::int, count(*) filter (where received_on >= '2025-01-01')::int, min(received_on)::text, max(received_on)::text,
               'AppFolio returns only about the last month' from silver.applications where ${sc}
        union all select 9, 'Units', count(*)::int, count(*)::int, null, null, 'Current unit list and rent roll' from silver.units where ${sc}
      ) x order by o`, ids),
    sq<{ year: string; gl_lines: number; work_orders: number; bills: number }>(`
      select y::text as year,
        (select count(*)::int from silver.gl_lines where extract(year from post_date) = y and ${sc}) gl_lines,
        (select count(*)::int from silver.work_orders where extract(year from created_on) = y and ${sc}) work_orders,
        (select count(*)::int from silver.bills where extract(year from bill_date) = y and ${sc}) bills
      from generate_series(2021, extract(year from current_date)::int) y order by y`, ids),
    query<{ db_size: string; bronze_rows: number; last_ok: string | null; runs: number }>(`
      select pg_size_pretty(pg_database_size(current_database())) db_size,
             (select count(*)::int from bronze.appfolio_report_rows) bronze_rows,
             (select max(finished_at)::text from bronze.sync_runs where status = 'ok') last_ok,
             (select count(*)::int from bronze.sync_runs where status = 'ok') runs`),
  ]);
  return { datasets, byYear, system: system[0] };
}
