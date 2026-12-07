-- The unit report leaves property_name blank for some properties and has no address to fall back on, so the unit
-- tables showed no building. Such a unit takes its name from the property directory, with the same fallback as
-- silver.properties. As in the other views, row-level security (security_invoker) keeps the join to one organization.
create or replace view silver.units with (security_invoker = true) as
select u.unit_id, u.property_id, coalesce(u.property_name, p.property_name) as property_name, u.unit_name,
       u.market_rent, u.advertised_rent, u.bedrooms, u.sqft, u.created_on, u.rent_ready,
       r.status as rent_roll_status,
       coalesce(r.status !~ '^Vacant', false) as is_occupied,
       r.occupancy_id, r.rent, r.lease_from, r.lease_to, r.move_in, r.last_move_out, r.past_due,
       r.last_rent_increase, r.next_rent_increase
from (
  select silver.big(payload->>'unit_id') as unit_id, silver.big(payload->>'property_id') as property_id,
         nullif(payload->>'property_name', '') as property_name, payload->>'unit_name' as unit_name,
         silver.money(payload->>'market_rent') as market_rent, silver.money(payload->>'advertised_rent') as advertised_rent,
         nullif(payload->>'bedrooms', '')::numeric as bedrooms, nullif(payload->>'sqft', '')::numeric as sqft,
         silver.dt(payload->>'created_on') as created_on, (payload->>'rent_ready') = 'Yes' as rent_ready
  from bronze.current_rows where report = 'unit_directory'
) u
left join (
  select silver.big(payload->>'unit_id') as unit_id, payload->>'status' as status,
         silver.big(payload->>'occupancy_id') as occupancy_id, silver.money(payload->>'rent') as rent,
         silver.dt(payload->>'lease_from') as lease_from, silver.dt(payload->>'lease_to') as lease_to,
         silver.dt(payload->>'move_in') as move_in, silver.dt(payload->>'last_move_out') as last_move_out,
         silver.money(payload->>'past_due') as past_due,
         silver.dt(payload->>'last_rent_increase') as last_rent_increase, silver.dt(payload->>'next_rent_increase') as next_rent_increase
  from bronze.current_rows where report = 'rent_roll'
) r using (unit_id)
left join (
  select distinct on (silver.big(payload->>'property_id'))
         silver.big(payload->>'property_id') as property_id,
         coalesce(nullif(payload->>'property_name', ''), nullif(payload->>'property_street', ''), nullif(payload->>'property_address', '')) as property_name
  from bronze.current_rows where report = 'property_directory'
  order by silver.big(payload->>'property_id'), last_seen_at desc
) p on p.property_id = u.property_id;
