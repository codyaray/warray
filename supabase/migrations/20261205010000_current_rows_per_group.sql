-- Importing a second property group must add to the data, not replace it. "Current" is the latest successful run of
-- each (report, scope) for each property-group filter, so group A's run no longer hides group B's rows.
create or replace view bronze.current_rows as
select r.report, r.scope, r.payload, r.first_seen_at, r.last_seen_at
from bronze.appfolio_report_rows r
join (
  select report, scope, max(id) as run_id
  from bronze.sync_runs
  where status = 'ok'
  group by report, scope, coalesce(params #>> '{properties,property_groups_ids}', '')
) l on l.report = r.report and l.scope = r.scope and r.last_seen_run_id = l.run_id;

-- A property AppFolio has not named is shown by its street address.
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
       payload->>'property_type' as property_type
from bronze.current_rows where report = 'property_directory';
