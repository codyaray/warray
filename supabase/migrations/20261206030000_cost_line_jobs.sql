-- Tags each cost line with the job it paid for, so costs can be read by job and job type (capital, repair, unit turn).
-- The ledger line is the PAYMENT and shares no id with the bill, so the two are paired on building, account number,
-- payment date, amount and check reference. Identical lines are paired one to one in id order. Journal entries and card
-- allocations have no bill and so no job.

-- Appends the two columns the pairing needs.
create or replace view silver.bills as
select silver.big(payload->>'txn_id') as txn_id,
       silver.big(payload->>'payable_invoice_detail_id') as bill_line_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'vendor_id') as vendor_id,
       payload->>'payee_name' as payee_name,
       payload->>'account_name' as account_name,
       payload->>'approval_status' as approval_status,
       silver.dt(payload->>'bill_date') as bill_date,
       silver.dt(payload->>'due_date') as due_date,
       silver.dt(payload->>'payment_date') as payment_date,
       silver.money(payload->>'paid') as paid,
       silver.money(payload->>'unpaid') as unpaid,
       silver.big(payload->>'work_order_id') as work_order_id,
       nullif(trim(payload->>'account_number'), '') as account_number,
       nullif(trim(payload->>'check_number'), '') as check_number
from bronze.current_rows where report = 'bill_detail';

create materialized view gold.cost_line_jobs as
with payments as (
  select c.txn_detail_id, c.property_id, trim(c.account_number) as account_number, c.post_date as paid_on, c.amount,
         trim(d.reference) as reference,
         row_number() over (partition by c.property_id, trim(c.account_number), c.post_date, c.amount, trim(d.reference)
                            order by c.txn_detail_id) as n
  from gold.cost_lines c
  join silver.gl_detail d using (txn_detail_id, account_id)
  where nullif(trim(d.reference), '') is not null
),
bills as (
  select bill_line_id, property_id, account_number, payment_date as paid_on, paid as amount, check_number as reference,
         row_number() over (partition by property_id, account_number, payment_date, paid, check_number
                            order by bill_line_id) as n
  from silver.bills
  where check_number is not null
)
select p.txn_detail_id, b.bill_line_id, j.job_key
from payments p
join bills b using (property_id, account_number, paid_on, amount, reference, n)
join gold.job_bill_lines j using (bill_line_id);
create unique index on gold.cost_line_jobs (txn_detail_id);

-- Job names and types are applied on read. A suggested cluster counts as a job under the same rule as the Jobs page:
-- the owner named it, or it reaches the job_suggest_min_total setting.
create view gold.cost_lines_tagged as
select c.*, j.job_key, j.title as job_title, j.job_type
from gold.cost_lines c
left join gold.cost_line_jobs l using (txn_detail_id)
left join gold.jobs_named j
  on j.job_key = l.job_key
 and (j.kind <> 'Suggested' or j.is_named
      or j.total >= (select value from app.settings where key = 'job_suggest_min_total'));

create or replace function silver.refresh_all() returns void language plpgsql as $$
begin
  refresh materialized view silver.accounts;
  refresh materialized view silver.gl_lines;
  refresh materialized view silver.occupancies;
  refresh materialized view gold.job_bill_lines;
  refresh materialized view gold.jobs;
  refresh materialized view gold.cost_lines;
  refresh materialized view gold.cost_line_jobs;
  analyze silver.accounts;
  analyze silver.gl_lines;
  analyze silver.occupancies;
  analyze gold.jobs;
  analyze gold.cost_lines;
  analyze gold.cost_line_jobs;
end $$;
