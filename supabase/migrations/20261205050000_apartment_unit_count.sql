-- AppFolio lists garage, parking and storage spaces as units. Per-unit figures (reserve per unit, rent per unit,
-- requests per unit) are about apartments and commercial suites, so those spaces are not counted. AppFolio's own
-- figure is kept as appfolio_unit_count.
create or replace view silver.properties as
select silver.big(p.payload->>'property_id') as property_id,
       coalesce(nullif(p.payload->>'property_name', ''), nullif(p.payload->>'property_street', ''), nullif(p.payload->>'property_address', '')) as property_name,
       (silver.big(p.payload->>'units') - coalesce(s.spaces, 0))::int as unit_count,
       silver.money(p.payload->>'sqft') as sqft,
       nullif(p.payload->>'year_built', '')::int as year_built,
       silver.money(p.payload->>'management_fee_percent') as management_fee_percent,
       silver.big(p.payload->>'portfolio_id') as portfolio_id,
       p.payload->>'portfolio' as portfolio_name,
       p.payload->>'property_street' as street,
       p.payload->>'property_city' as city,
       p.payload->>'property_state' as state,
       p.payload->>'property_zip' as zip,
       p.payload->>'property_type' as property_type,
       p.group_id as property_group_id,
       silver.money(p.payload->>'reserve') as reserve_required,
       silver.big(p.payload->>'units')::int as appfolio_unit_count
from bronze.current_rows p
left join (
  select silver.big(payload->>'property_id') as property_id, count(*)::int as spaces
  from bronze.current_rows
  where report = 'unit_directory' and payload->>'unit_name' ~* '(garage|parking|storage)'
  group by 1
) s on s.property_id = silver.big(p.payload->>'property_id')
where p.report = 'property_directory';
