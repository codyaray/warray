-- Renewals and re-lets. A renewal does not create a new occupancy: the same occupancy_id continues with a new
-- last_lease_renewal and last_rent_increase. The rent before it is the tenant's own rent charge in the month before the
-- increase, taken from the tenant ledger (resident_financial_activity), which keeps one row per tenant, account and month.
-- Every view restates security_invoker and carries org_id through each join.

-- Rent charged per unit and ledger series (one series per tenant group) per month. The ledger has no ids, so a row is
-- matched to its unit by unit_address, as silver.tenant_ledger_monthly does for the property. Which accounts are rent is
-- the organization's mapping, not a number here.
create view silver.unit_rent_monthly with (security_invoker = true) as
with addr as (
  select distinct on (org_id, payload->>'unit_address')
         org_id, payload->>'unit_address' as unit_address, silver.big(payload->>'unit_id') as unit_id
  from bronze.current_rows
  where report = 'unit_directory' and nullif(payload->>'unit_address', '') is not null
  order by org_id, payload->>'unit_address', last_seen_at desc
)
select t.org_id, a.unit_id, (t.scope || '-01')::date as month, t.payload->>'occupancy_name' as ledger_name,
       sum(silver.money(t.payload->>'sum_charges')) as rent
from bronze.current_rows t
join addr a on a.org_id = t.org_id and a.unit_address = t.payload->>'unit_address'
join app.account_mapping m on m.org_id = t.org_id and m.role = 'rent_income'
  and m.account_number = split_part(t.payload->>'account', ' - ', 1)
where t.report = 'resident_financial_activity'
group by t.org_id, a.unit_id, t.scope, t.payload->>'occupancy_name';

-- One row per occupancy with a renewal on record. rent_before is null when the ledger cannot give it: no charge the month
-- before the increase, or the tenant moved in during that month (a part-month charge). A renewal dated in the future is
-- signed but not started: its rent_before is today's rent, and rent_after and uplift stay null, because the new rent is not
-- on the rent roll yet.
create view gold.lease_renewals with (security_invoker = true) as
with inc as (
  select org_id, silver.big(payload->>'occupancy_id') as occupancy_id, max(silver.dt(payload->>'last_rent_increase')) as rent_increase_on
  from bronze.current_rows where report = 'tenant_directory'
  group by org_id, silver.big(payload->>'occupancy_id')
), r as (
  select o.org_id, o.occupancy_id, o.unit_id, o.property_id, u.property_name, u.unit_name, o.move_in, o.move_out,
         o.last_lease_renewal as renewed_on, i.rent_increase_on, o.rent as current_rent,
         date_trunc('month', coalesce(i.rent_increase_on, o.last_lease_renewal))::date as increase_month
  from silver.occupancies o
  join silver.units u on u.org_id = o.org_id and u.unit_id = o.unit_id
  left join inc i on i.org_id = o.org_id and i.occupancy_id = o.occupancy_id
  where o.last_lease_renewal is not null
), led as materialized (
  select org_id, unit_id, month, ledger_name, rent from silver.unit_rent_monthly where rent > 0
), s as (
  -- The tenant's ledger series: the one charging the most in the increase month.
  select distinct on (r.org_id, r.occupancy_id) r.org_id, r.occupancy_id, m.ledger_name
  from r
  join led m on m.org_id = r.org_id and m.unit_id = r.unit_id and m.month = r.increase_month
  order by r.org_id, r.occupancy_id, m.rent desc
), b as (
  select r.org_id, r.occupancy_id, m.rent as rent_before
  from r
  join s on s.org_id = r.org_id and s.occupancy_id = r.occupancy_id
  join led m on m.org_id = s.org_id and m.unit_id = r.unit_id and m.ledger_name = s.ledger_name
    and m.month = (r.increase_month - interval '1 month')::date
  where r.move_in <= m.month
), x as (
  select r.*, (r.renewed_on > current_date or r.rent_increase_on > current_date) as starts_later, b.rent_before
  from r left join b on b.org_id = r.org_id and b.occupancy_id = r.occupancy_id
)
select x.occupancy_id, x.unit_id, x.property_id, x.property_name, x.unit_name, x.move_in, x.move_out,
       x.renewed_on, x.rent_increase_on, x.starts_later,
       case when x.starts_later then x.current_rent else x.rent_before end as rent_before,
       case when not x.starts_later and x.current_rent > 0 then x.current_rent end as rent_after,
       case when not x.starts_later and x.rent_before > 0 and x.current_rent > 0 then x.current_rent - x.rent_before end as uplift,
       case when not x.starts_later and x.rent_before > 0 and x.current_rent > 0
            then round(100 * (x.current_rent - x.rent_before) / x.rent_before, 1) end as uplift_pct,
       case when not x.starts_later and x.rent_before > 0 and x.current_rent > 0 then 12 * (x.current_rent - x.rent_before) end as annual_value_added,
       x.org_id
from x;

-- AppFolio's lease expiration report: leases still to end, with the rent, market rent and whether AppFolio counts the lease
-- eligible for renewal. One row per occupancy (a co-tenant lease can be listed once per tenant); a month-to-month lease has
-- no lease_expires. The property name comes from the unit, as AppFolio leaves it blank on some rows.
create view silver.lease_expirations with (security_invoker = true) as
select distinct on (b.org_id, silver.big(b.payload->>'occupancy_id'))
       silver.big(b.payload->>'occupancy_id') as occupancy_id, silver.big(b.payload->>'unit_id') as unit_id,
       silver.big(b.payload->>'property_id') as property_id, u.property_name, u.unit_name,
       silver.dt(b.payload->>'lease_expires') as lease_expires, silver.money(b.payload->>'rent') as rent,
       silver.money(b.payload->>'market_rent') as market_rent, b.payload->>'status' as renewal_status,
       silver.dt(b.payload->>'last_lease_renewal') as last_lease_renewal, b.org_id
from bronze.current_rows b
left join silver.units u on u.org_id = b.org_id and u.unit_id = silver.big(b.payload->>'unit_id')
where b.report = 'lease_expiration_detail'
order by b.org_id, silver.big(b.payload->>'occupancy_id'), b.last_seen_at desc;

-- Re-let uplift: a tenancy that started after another one in the same unit ended, against what that previous tenancy was
-- paying. The previous rent is the largest rent charge in the unit in its last three months (a part-month charge is
-- smaller, so the largest is the full rent), from the ledger, because the tenant directory keeps no rent for most
-- tenants who have left. Only tenancies not renewed since move-in, so their rent is the one they started at. A different
-- figure from a renewal's uplift: the two are never added.
create view gold.relet_uplift with (security_invoker = true) as
with led as materialized (
  select org_id, unit_id, month, rent from silver.unit_rent_monthly where rent > 0
), p as (
  select o.org_id, o.occupancy_id, q.move_out as previous_move_out,
         (select max(l.rent) from led l
          where l.org_id = o.org_id and l.unit_id = o.unit_id
            and l.month between (date_trunc('month', q.move_out) - interval '2 months')::date and date_trunc('month', q.move_out)::date) as previous_rent
  from silver.occupancies o
  join lateral (
    select z.move_out from silver.occupancies z
    where z.org_id = o.org_id and z.unit_id = o.unit_id and z.occupancy_id <> o.occupancy_id
      and z.move_out is not null and z.move_out <= o.move_in
    order by z.move_out desc limit 1
  ) q on true
  where o.move_in is not null
)
select o.occupancy_id, o.unit_id, o.property_id, u.property_name, u.unit_name, o.move_in,
       p.previous_move_out, p.previous_rent, o.rent as new_rent,
       o.rent - p.previous_rent as uplift, round(100 * (o.rent - p.previous_rent) / p.previous_rent, 1) as uplift_pct,
       12 * (o.rent - p.previous_rent) as annual_value_added, o.org_id
from silver.occupancies o
join silver.units u on u.org_id = o.org_id and u.unit_id = o.unit_id
join p on p.org_id = o.org_id and p.occupancy_id = o.occupancy_id
where o.rent > 0 and p.previous_rent > 0
  and (o.last_lease_renewal is null or o.last_lease_renewal <= o.move_in);

-- The renewal list reads these as the app role.
grant select on silver.unit_rent_monthly, silver.lease_expirations, gold.lease_renewals, gold.relet_uplift to ream_app, ream_worker;
