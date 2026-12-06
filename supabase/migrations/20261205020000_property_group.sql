-- Know which AppFolio property group each row was imported for, so "Warray" stays Warray when other groups are
-- imported alongside it. Columns are appended, so dependent views are unaffected.
create or replace view bronze.current_rows as
select r.report, r.scope, r.payload, r.first_seen_at, r.last_seen_at, l.group_id
from bronze.appfolio_report_rows r
join (
  select report, scope, max(id) as run_id,
         (params #>> '{properties,property_groups_ids,0}')::int as group_id
  from bronze.sync_runs
  where status = 'ok'
  group by report, scope, (params #>> '{properties,property_groups_ids,0}')::int
) l on l.report = r.report and l.scope = r.scope and r.last_seen_run_id = l.run_id;

create or replace view silver.properties as
select silver.big(payload->>'property_id') as property_id,
       coalesce(nullif(payload->>'property_name', ''), nullif(payload->>'property_street', ''), nullif(payload->>'property_address', '')) as property_name,
       silver.big(payload->>'units')::int as unit_count,
       silver.money(payload->>'sqft') as sqft,
       nullif(payload->>'year_built', '')::int as year_built,
       silver.money(payload->>'management_fee_percent') as management_fee_percent,
       silver.big(payload->>'portfolio_id') as portfolio_id,
       payload->>'portfolio' as portfolio_name,
       payload->>'property_street' as street,
       payload->>'property_city' as city,
       payload->>'property_state' as state,
       payload->>'property_zip' as zip,
       payload->>'property_type' as property_type,
       group_id as property_group_id
from bronze.current_rows where report = 'property_directory';
