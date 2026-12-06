-- silver.occupancies is read once per unit per month by the occupancy history, and as a plain view it re-parsed
-- the raw tenant rows each time (5 seconds). Materialized now; refresh with silver.refresh_all() after an import.
drop view gold.occupancy_monthly;
drop view silver.occupancies;

create materialized view silver.occupancies as
select silver.big(payload->>'occupancy_id') as occupancy_id,
       silver.big(payload->>'unit_id') as unit_id,
       silver.big(payload->>'property_id') as property_id,
       min(silver.dt(payload->>'move_in')) as move_in,
       case when count(*) filter (where nullif(payload->>'move_out', '') is null) > 0 then null
            else max(silver.dt(payload->>'move_out')) end as move_out,
       min(silver.dt(payload->>'lease_from')) as lease_from,
       max(silver.dt(payload->>'lease_to')) as lease_to,
       max(silver.money(payload->>'rent')) as rent,
       max(silver.dt(payload->>'last_lease_renewal')) as last_lease_renewal
from bronze.current_rows where report = 'tenant_directory'
group by 1, 2, 3;
create index occupancies_unit_idx on silver.occupancies (unit_id);
create index occupancies_property_idx on silver.occupancies (property_id);

create view gold.occupancy_monthly as
with months as (
  select m::date as month_start,
         least((m + interval '1 month - 1 day')::date, current_date) as as_of
  from generate_series(date '2021-10-01', date_trunc('month', current_date), interval '1 month') m
)
select mo.month_start as month, u.property_id, u.property_name,
       count(*)::int as units,
       count(*) filter (where exists (
         select 1 from silver.occupancies o
         where o.unit_id = u.unit_id and o.move_in <= mo.as_of and (o.move_out is null or o.move_out > mo.as_of)
       ))::int as occupied_units
from months mo
join silver.units u on u.created_on <= mo.as_of
group by 1, 2, 3;

create or replace function silver.refresh_all() returns void language plpgsql as $$
begin
  refresh materialized view silver.accounts;
  refresh materialized view silver.gl_lines;
  refresh materialized view silver.occupancies;
  analyze silver.accounts;
  analyze silver.gl_lines;
  analyze silver.occupancies;
end $$;
