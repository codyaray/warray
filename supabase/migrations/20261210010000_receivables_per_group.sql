-- Each property group shows its own newest snapshot of what is owed.
--
-- aged_receivables_detail and delinquency are one call per property group per day. silver.receivables took the newest DAY
-- of the whole organization, so a group whose call failed that night (or ran before midnight when the others ran after
-- it) had no receivables, which reads as zero. It also read the day from the rows, so a snapshot with nothing owed was
-- invisible and older balances came back. silver.delinquency was already per group, but could count a property that is in
-- two groups twice.
--
-- Now both read bronze.current_snapshot_rows: per group, the newest successful run, whether or not it returned rows. A
-- property in several groups is read from one of those snapshots only, the newest that asked about it, so it is never
-- counted twice, and a newer one that shows nothing owed wins over an older balance.

-- Which properties a group-filtered call asked about: the group's list at the time. Null on runs from before this column,
-- which then count only for the properties they returned rows for.
alter table bronze.sync_runs add column property_ids bigint[];
comment on column bronze.sync_runs.property_ids is 'The properties of the property group when this call was made.';

create view bronze.current_snapshot_rows with (security_invoker = true) as
with snapshot as (
  select distinct on (org_id, report, params #>> '{properties,property_groups_ids,0}')
         org_id, report, id as run_id, scope, property_ids
  from bronze.sync_runs
  where report in ('aged_receivables_detail', 'delinquency') and status = 'ok'
  order by org_id, report, params #>> '{properties,property_groups_ids,0}', scope desc, id desc
), snapshot_rows as (
  select r.org_id, s.report, s.run_id, s.scope, silver.big(r.payload->>'property_id') as property_id, r.payload
  from snapshot s
  join bronze.appfolio_report_rows r
    on r.org_id = s.org_id and r.report = s.report and r.scope = s.scope and r.last_seen_run_id = s.run_id
), source as (
  select distinct on (org_id, report, property_id) org_id, report, property_id, run_id
  from (
    select org_id, report, unnest(property_ids) as property_id, run_id, scope from snapshot
    union all
    select org_id, report, property_id, run_id, scope from snapshot_rows
  ) asked
  order by org_id, report, property_id, scope desc, run_id desc
)
select r.report, r.scope, r.property_id, r.payload, r.org_id
from snapshot_rows r
left join source s on s.org_id = r.org_id and s.report = r.report and s.property_id = r.property_id
-- A row that names no property cannot be matched to another group's, so it stays.
where r.property_id is null or s.run_id = r.run_id;

grant select on bronze.current_snapshot_rows to ream_app, ream_worker;

create or replace view silver.receivables with (security_invoker = true) as
select property_id,
       silver.big(payload->>'unit_id') as unit_id,
       silver.big(payload->>'occupancy_id') as occupancy_id,
       payload->>'tenant_status' as tenant_status,
       silver.dt(payload->>'posting_date') as posting_date,
       silver.money(payload->>'amount_receivable') as amount_receivable,
       silver.money(payload->>'0_to30') as d0_30,
       silver.money(payload->>'30_to60') as d30_60,
       silver.money(payload->>'60_to90') as d60_90,
       silver.money(payload->>'90_plus') as d90_plus,
       org_id
from bronze.current_snapshot_rows
where report = 'aged_receivables_detail';

create or replace view silver.delinquency with (security_invoker = true) as
select property_id,
       silver.big(payload->>'unit_id') as unit_id,
       silver.big(payload->>'occupancy_id') as occupancy_id,
       payload->>'unit' as unit_name,
       payload->>'name' as tenant_name,
       payload->>'tenant_status' as tenant_status,
       nullif(payload->>'tags', '') as tags,
       silver.money(payload->>'amount_receivable') as amount_receivable,
       silver.money(payload->>'00_to30') as d0_30,
       silver.money(payload->>'30_plus') as d30_plus,
       silver.money(payload->>'deposit') as deposit,
       silver.dt(payload->>'last_payment') as last_payment_on,
       scope::date as as_of,
       org_id
from bronze.current_snapshot_rows
where report = 'delinquency';
