import { query } from "@/lib/db";

export type Job = {
  job_key: string; kind: string; property_id: number | null; property_name: string | null; unit_name: string | null; title: string; is_named: boolean; job_type: string;
  from_date: string | null; to_date: string | null; bills: number; total: number; unpaid: number; vendors: string | null; accounts: string | null;
  days: number | null; target_days: number | null; reported_billed: number | null;
};

/** The first day jobs and bills reach back to: January 1 of the year in app.settings (history_since_year). */
async function since() {
  const [r] = await query<{ d: string }>("select make_date((select value from app.settings where key = 'history_since_year')::int, 1, 1)::text as d");
  return r.d;
}

/** Jobs that started or ended since 2025, biggest first. */
export async function jobs(ids: number[] | null, kind?: Job["kind"]) {
  const rows = await query<Job>(`
    select job_key, kind, property_id, property_name, unit_name, title, is_named, job_type,
           to_char(from_date, 'YYYY-MM-DD') from_date, to_char(to_date, 'YYYY-MM-DD') to_date,
           bills, total::float total, unpaid::float unpaid, vendors, accounts, days, target_days, reported_billed::float reported_billed
    from gold.jobs_named
    where coalesce(to_date, from_date) >= $2 and ($1::bigint[] is null or property_id = any($1::bigint[])) and ($3::text is null or kind = $3)
      and (kind <> 'Suggested' or total >= (select value from app.settings where key = 'job_suggest_min_total'))
      and (kind <> 'Work order' or total >= (select value from app.settings where key = 'job_work_order_min_total'))
    order by total desc`, [ids, await since(), kind ?? null]);
  return rows;
}

export async function jobByKey(key: string) {
  const [job] = await query<Job>(`
    select job_key, kind, property_id, property_name, unit_name, title, is_named, job_type,
           to_char(from_date, 'YYYY-MM-DD') from_date, to_char(to_date, 'YYYY-MM-DD') to_date,
           bills, total::float total, unpaid::float unpaid, vendors, accounts, days, target_days, reported_billed::float reported_billed
    from gold.jobs_named where job_key = $1`, [key]);
  const lines = await query<{ bill_date: string; payee_name: string; account_name: string; approval_status: string; paid: number; unpaid: number }>(`
    select to_char(b.bill_date, 'YYYY-MM-DD') bill_date, b.payee_name, b.account_name, b.approval_status,
           coalesce(b.paid, 0)::float paid, coalesce(b.unpaid, 0)::float unpaid
    from gold.job_bill_lines l join silver.bills b using (bill_line_id) where l.job_key = $1 order by b.bill_date, b.payee_name`, [key]);
  // A turn's work orders that carry an amount but have no bill line: not in the job's total.
  const unbilled = key.startsWith("turn:") ? await query<{ work_order_id: number; created_on: string | null; description: string | null; vendor_name: string | null; amount: number }>(`
    -- Each report is read once: joining the plain views row by row takes over a minute.
    with w as materialized (
      select payload from bronze.current_rows where report = 'work_order' and 'turn:' || (payload->>'unit_turn_id') = $1
    ),
    billed as materialized (select distinct work_order_id from silver.bills where work_order_id is not null)
    select silver.big(w.payload->>'work_order_id') work_order_id, to_char(silver.dt(w.payload->>'created_at'), 'YYYY-MM-DD') created_on,
           w.payload->>'job_description' description, w.payload->>'vendor' vendor_name, silver.money(w.payload->>'amount')::float amount
    from w
    where silver.money(w.payload->>'amount') > 0 and silver.dt(w.payload->>'canceled_on') is null
      and silver.big(w.payload->>'work_order_id') not in (select work_order_id from billed)
    order by 2, 1`, [key]) : [];
  return { job: job ?? null, lines, unbilled };
}

/** Spend by month and job type, for the overview chart. */
export async function jobSpendByMonth(ids: number[] | null) {
  return query<Record<string, string | number | null>>(`
    select to_char(date_trunc('month', coalesce(to_date, from_date)), 'YYYY-MM') as month,
           coalesce(sum(total) filter (where job_type = 'turn'), 0)::float turns,
           coalesce(sum(total) filter (where job_type = 'capital'), 0)::float capital,
           coalesce(sum(total) filter (where job_type in ('repair', 'other')), 0)::float repairs
    from gold.jobs_named where coalesce(to_date, from_date) >= $2 and ($1::bigint[] is null or property_id = any($1::bigint[]))
    group by 1 order by 1`, [ids, await since()]);
}

export type UnlinkedBill = { bill_date: string; property_name: string | null; payee_name: string; account_name: string; approval_status: string; amount: number; unpaid: number };

/** The largest repair, unit-turn and capital bills since 2025 that no work order claims, for checking in AppFolio. */
export async function unlinkedBills(ids: number[] | null) {
  return query<UnlinkedBill>(`
    select to_char(b.bill_date, 'YYYY-MM-DD') as bill_date, p.property_name, b.payee_name, b.account_name, b.approval_status,
           (coalesce(b.paid, 0) + coalesce(b.unpaid, 0))::float as amount, coalesce(b.unpaid, 0)::float as unpaid
    from silver.bills b left join silver.accounts a on a.name = b.account_name left join silver.properties p on p.property_id = b.property_id
    where b.work_order_id is null and b.bill_date >= $2
      and (a.expense_group in ('repairs_and_maintenance', 'unit_turns') or b.account_name ~* 'capital|improvement')
      and b.account_name !~* 'landscap|management|distribution|clearing'
      and ($1::bigint[] is null or b.property_id = any($1::bigint[]))
    order by amount desc limit 100`, [ids, await since()]);
}
