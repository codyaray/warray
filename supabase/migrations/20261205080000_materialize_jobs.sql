-- The jobs views re-parse the raw bill and unit rows on every read. Materialized now; silver.refresh_all() refreshes them.
drop view gold.jobs;
drop view gold.job_bill_lines;

create materialized view gold.job_bill_lines as
select 'wo:' || b.work_order_id as job_key, b.bill_line_id from silver.bills b
  join silver.work_orders w on w.work_order_id = b.work_order_id where w.unit_turn_id is null
union all
select 'turn:' || w.unit_turn_id, b.bill_line_id from silver.bills b
  join silver.work_orders w on w.work_order_id = b.work_order_id where w.unit_turn_id is not null
union all
select job_key, bill_line_id from silver.unlinked_job_bills;
create index on gold.job_bill_lines (job_key);

create materialized view gold.jobs as
with u as materialized (select unit_id, unit_name from silver.units),
bills as materialized (select bill_line_id, property_id, payee_name, account_name, bill_date, paid, unpaid from silver.bills),
lines as (
  select l.job_key, count(*)::int bills,
         sum(coalesce(b.paid, 0) + coalesce(b.unpaid, 0)) total, sum(coalesce(b.unpaid, 0)) unpaid,
         min(b.bill_date) first_bill, max(b.bill_date) last_bill,
         string_agg(distinct b.payee_name, ', ') vendors, string_agg(distinct b.account_name, ', ') accounts,
         min(b.property_id) property_id
  from gold.job_bill_lines l join bills b using (bill_line_id) group by 1
),
base as (
  select 'turn:' || t.unit_turn_id as job_key, 'Unit turn' as kind, t.property_id, u.unit_name,
         'Turned ' || coalesce(u.unit_name, 'unit') as auto_title, t.move_out_date as from_date, coalesce(t.turn_end_date, l.last_bill) as to_date,
         t.days_to_complete as days, t.target_days, t.total_billed as reported_billed
  from silver.unit_turns t join lines l on l.job_key = 'turn:' || t.unit_turn_id left join u on u.unit_id = t.unit_id
  union all
  select 'wo:' || w.work_order_id, 'Work order', w.property_id, u.unit_name,
         coalesce(w.issue, w.work_order_type, 'Work order') || coalesce(' · ' || u.unit_name, ''), w.created_on, coalesce(w.completed_on, w.work_done_on, l.last_bill),
         null, null, null
  from silver.work_orders w join lines l on l.job_key = 'wo:' || w.work_order_id left join u on u.unit_id = w.unit_id
  where w.unit_turn_id is null
  union all
  select l.job_key, 'Suggested', l.property_id, null, l.accounts || ' · ' || l.vendors, l.first_bill, l.last_bill, null, null, null
  from lines l where l.job_key like 'sug:%' and l.total >= 1000
)
select b.job_key, b.kind, b.property_id, b.unit_name, b.auto_title, b.from_date, b.to_date,
       l.bills, l.total, l.unpaid, l.vendors, l.accounts, b.days, b.target_days, b.reported_billed
from base b join lines l using (job_key);
create index on gold.jobs (kind);

-- Names are applied on read, so naming a job does not need a refresh.
create view gold.jobs_named as
select j.job_key, j.kind, j.property_id, p.property_name, j.unit_name,
       coalesce(n.name, j.auto_title) as title, n.name is not null as is_named,
       coalesce(n.job_type, case j.kind when 'Unit turn' then 'turn' else 'repair' end) as job_type,
       j.from_date, j.to_date, j.bills, j.total, j.unpaid, j.vendors, j.accounts, j.days, j.target_days, j.reported_billed
from gold.jobs j left join silver.properties p on p.property_id = j.property_id left join app.job_names n on n.job_key = j.job_key;

create or replace function silver.refresh_all() returns void language plpgsql as $$
begin
  refresh materialized view silver.accounts;
  refresh materialized view silver.gl_lines;
  refresh materialized view silver.occupancies;
  refresh materialized view gold.job_bill_lines;
  refresh materialized view gold.jobs;
  analyze silver.accounts;
  analyze silver.gl_lines;
  analyze silver.occupancies;
  analyze gold.jobs;
end $$;
