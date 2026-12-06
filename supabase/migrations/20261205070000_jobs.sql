-- "Jobs": the middle level between a single bill and the P&L. A job is a unit turn, a work order, or a cluster of
-- bills that look like one piece of work. Names and types the owner gives to jobs are kept in app.job_names.

create table app.job_names (
  job_key    text primary key,
  name       text not null,
  job_type   text not null default 'repair' check (job_type in ('capital', 'repair', 'turn', 'other')),
  updated_at timestamptz not null default now()
);
alter table app.job_names enable row level security;
revoke all on app.job_names from anon, authenticated;

-- Bills that no work order claims, in the kinds of account where a job is likely (repairs, turns, capital).
create view silver.unlinked_job_bills as
select b.txn_id, b.bill_line_id, b.property_id, b.payee_name, b.account_name, b.bill_date,
       'sug:' || b.property_id || '|' || b.account_name || '|' || coalesce(b.payee_name, '') || '|' || to_char(b.bill_date, 'YYYY-MM') as job_key
from silver.bills b
left join silver.accounts a on a.name = b.account_name
where b.work_order_id is null
  and (a.expense_group in ('repairs_and_maintenance', 'unit_turns') or b.account_name ~* 'capital|improvement')
  and b.account_name !~* 'landscap|management|distribution|clearing';

-- Every bill line that belongs to a job, with the job's key.
create view gold.job_bill_lines as
select 'wo:' || b.work_order_id as job_key, b.bill_line_id from silver.bills b
  join silver.work_orders w on w.work_order_id = b.work_order_id where w.unit_turn_id is null
union all
select 'turn:' || w.unit_turn_id, b.bill_line_id from silver.bills b
  join silver.work_orders w on w.work_order_id = b.work_order_id where w.unit_turn_id is not null
union all
select job_key, bill_line_id from silver.unlinked_job_bills;

create view gold.jobs as
with lines as (
  select l.job_key, count(*)::int bills,
         sum(coalesce(b.paid, 0) + coalesce(b.unpaid, 0)) total, sum(coalesce(b.unpaid, 0)) unpaid,
         min(b.bill_date) first_bill, max(b.bill_date) last_bill,
         string_agg(distinct b.payee_name, ', ') vendors, string_agg(distinct b.account_name, ', ') accounts,
         min(b.property_id) property_id
  from gold.job_bill_lines l join silver.bills b using (bill_line_id) group by 1
),
base as (
  select 'turn:' || t.unit_turn_id as job_key, 'Unit turn' as kind, t.property_id, u.unit_name,
         'Turned ' || coalesce(u.unit_name, 'unit') as auto_title, t.move_out_date as from_date, coalesce(t.turn_end_date, l.last_bill) as to_date,
         t.days_to_complete as days, t.target_days, t.total_billed as reported_billed
  from silver.unit_turns t join lines l on l.job_key = 'turn:' || t.unit_turn_id left join silver.units u on u.unit_id = t.unit_id
  union all
  select 'wo:' || w.work_order_id, 'Work order', w.property_id, u.unit_name,
         coalesce(w.issue, w.work_order_type, 'Work order') || coalesce(' · ' || u.unit_name, ''), w.created_on, coalesce(w.completed_on, w.work_done_on, l.last_bill),
         null, null, null
  from silver.work_orders w join lines l on l.job_key = 'wo:' || w.work_order_id left join silver.units u on u.unit_id = w.unit_id
  where w.unit_turn_id is null
  union all
  select l.job_key, 'Suggested', l.property_id, null, l.accounts || ' · ' || l.vendors, l.first_bill, l.last_bill, null, null, null
  from lines l where l.job_key like 'sug:%' and l.total >= 1000
)
select b.job_key, b.kind, b.property_id, p.property_name, b.unit_name,
       coalesce(n.name, b.auto_title) as title, n.name is not null as is_named, coalesce(n.job_type,
         case b.kind when 'Unit turn' then 'turn' else 'repair' end) as job_type,
       b.from_date, b.to_date, l.bills, l.total, l.unpaid, l.vendors, l.accounts,
       b.days, b.target_days, b.reported_billed
from base b join lines l using (job_key) left join silver.properties p on p.property_id = b.property_id
left join app.job_names n on n.job_key = b.job_key;
