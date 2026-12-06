-- Tunable thresholds move out of the code into app.settings (seeded with the values the code used), and the jobs view stops
-- hardcoding the size of a suggested job: it holds every cluster and the app filters by the setting.

insert into app.settings (key, value, note) values
  ('expense_increase_ratio',        1.5,  'Expense increases: flag when the last 3 months run at least this multiple of the 12 before'),
  ('expense_increase_min_monthly',  250,  'Expense increases: and at least this many dollars a month more'),
  ('expense_new_account_min_monthly', 1000, 'Expense increases: a brand-new account is flagged above this many dollars a month'),
  ('repeat_request_min',            4,    'Repeat maintenance: units with at least this many resident requests in 12 months'),
  ('repeat_system_min_requests',    6,    'Repeat systems: at least this many requests for one system at one building in 2 years'),
  ('repeat_system_min_months',      4,    'Repeat systems: spread over at least this many months'),
  ('capex_repeat_min_bills',        3,    'Repairs vs capex: at least this many bills in one repair account at one building in 2 years'),
  ('capex_repeat_min_total',        3000, 'Repairs vs capex: and at least this many dollars'),
  ('anomaly_min_amount',            3000, 'Watch list: a monthly cost group must exceed this to be flagged'),
  ('anomaly_ratio',                 2.5,  'Watch list: and exceed this multiple of the building''s usual month'),
  ('job_suggest_min_total',         1000, 'Jobs: smallest cluster of unlinked bills shown as a suggested job'),
  ('job_work_order_min_total',      250,  'Jobs: smallest work-order job listed'),
  ('history_since_year',            2025, 'First calendar year the job and bill lists reach back to')
on conflict (key) do nothing;

drop view gold.jobs_named;
drop materialized view gold.jobs;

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
  from lines l where l.job_key like 'sug:%'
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


