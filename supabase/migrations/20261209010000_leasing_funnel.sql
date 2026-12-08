-- The leasing funnel: listed, leads, showings and applications for each unit to fill.
-- `create or replace view` drops security_invoker unless it is restated, and only appends columns.

-- AppFolio returns some guest cards more than once: count a card once per unit, at its first inquiry.
create or replace view silver.leads with (security_invoker = true) as
select distinct on (org_id, silver.big(payload->>'guest_card_id'), silver.big(payload->>'unit_id'))
       silver.big(payload->>'guest_card_id') as lead_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       left(payload->>'received', 10)::date as received_on,
       coalesce(nullif(payload->>'source', ''), 'No Source Recorded') as source,
       payload->>'status' as status,
       payload->>'lead_type' as lead_type,
       org_id
from bronze.current_rows where report = 'guest_cards'
order by org_id, silver.big(payload->>'guest_card_id'), silver.big(payload->>'unit_id'), payload->>'received';

create view silver.showings with (security_invoker = true) as
select distinct on (org_id, silver.big(payload->>'showing_id'))
       silver.big(payload->>'showing_id') as showing_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       nullif(payload->>'showing_time', '')::timestamptz as showing_at,
       payload->>'status' as status,
       org_id
from bronze.current_rows where report = 'showings'
order by org_id, silver.big(payload->>'showing_id'), last_seen_at desc;

create or replace view silver.applications with (security_invoker = true) as
select silver.big(payload->>'rental_application_id') as application_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       left(payload->>'received', 10)::date as received_on,
       payload->>'status' as status,
       payload->>'application_status' as application_status,
       silver.dt(payload->>'approved_at') as approved_on,
       silver.dt(payload->>'decision_made_at') as decided_on,
       silver.dt(payload->>'move_in_date') as move_in_date,
       nullif(payload->>'time_to_conversion', '')::numeric as days_to_conversion,
       coalesce(nullif(payload->>'lead_source', ''), 'No Source Recorded') as source,
       org_id,
       nullif(payload->>'screening', '') as screening,
       silver.dt(payload->>'screened_on') as screened_on,
       nullif(payload->>'application_fee_paid', '') as fee_paid,
       silver.dt(payload->>'desired_move_in') as desired_move_in
from bronze.current_rows where report = 'rental_applications';

create or replace view silver.units with (security_invoker = true) as
select u.unit_id, u.property_id, coalesce(u.property_name, p.property_name) as property_name, u.unit_name,
       u.market_rent, u.advertised_rent, u.bedrooms, u.sqft, u.created_on, u.rent_ready,
       r.status as rent_roll_status,
       coalesce(r.status !~ '^Vacant', false) as is_occupied,
       r.occupancy_id, r.rent, r.lease_from, r.lease_to, r.move_in, r.last_move_out, r.past_due,
       r.last_rent_increase, r.next_rent_increase,
       u.org_id,
       u.posted_to_website, u.posted_to_internet
from (
  select org_id, silver.big(payload->>'unit_id') as unit_id, silver.big(payload->>'property_id') as property_id,
         nullif(payload->>'property_name', '') as property_name, payload->>'unit_name' as unit_name,
         silver.money(payload->>'market_rent') as market_rent, silver.money(payload->>'advertised_rent') as advertised_rent,
         nullif(payload->>'bedrooms', '')::numeric as bedrooms, nullif(payload->>'sqft', '')::numeric as sqft,
         silver.dt(payload->>'created_on') as created_on, (payload->>'rent_ready') = 'Yes' as rent_ready,
         coalesce((payload->>'posted_to_website') = 'Yes', false) as posted_to_website,
         coalesce((payload->>'posted_to_internet') = 'Yes', false) as posted_to_internet
  from bronze.current_rows where report = 'unit_directory'
) u
left join (
  select org_id, silver.big(payload->>'unit_id') as unit_id, payload->>'status' as status,
         silver.big(payload->>'occupancy_id') as occupancy_id, silver.money(payload->>'rent') as rent,
         silver.dt(payload->>'lease_from') as lease_from, silver.dt(payload->>'lease_to') as lease_to,
         silver.dt(payload->>'move_in') as move_in, silver.dt(payload->>'last_move_out') as last_move_out,
         silver.money(payload->>'past_due') as past_due,
         silver.dt(payload->>'last_rent_increase') as last_rent_increase, silver.dt(payload->>'next_rent_increase') as next_rent_increase
  from bronze.current_rows where report = 'rent_roll'
) r on r.org_id = u.org_id and r.unit_id = u.unit_id
left join (
  select distinct on (org_id, silver.big(payload->>'property_id'))
         org_id, silver.big(payload->>'property_id') as property_id,
         coalesce(nullif(payload->>'property_name', ''), nullif(payload->>'property_street', ''), nullif(payload->>'property_address', '')) as property_name
  from bronze.current_rows where report = 'property_directory'
  order by org_id, silver.big(payload->>'property_id'), last_seen_at desc
) p on p.org_id = u.org_id and p.property_id = u.property_id;

-- One row per unit to fill (vacant, on notice, or with an application still open). Activity counts from the last
-- tenancy's move-in: anything after it is about the next lease.
create view gold.leasing_funnel with (security_invoker = true) as
select u.org_id, u.property_id, u.unit_id, u.property_name, u.unit_name, u.rent_roll_status, u.advertised_rent,
       case when u.rent_roll_status ~ '^Vacant' then current_date - u.last_move_out end as days_vacant,
       u.posted_to_website, u.posted_to_internet,
       c.since,
       l.leads, l.last_lead_on,
       s.showings, s.showings_completed, s.showings_canceled, s.last_showing_at, s.next_showing_at,
       a.applications, a.applications_open, a.applications_screened, a.applications_approved
from silver.units u
cross join lateral (
  select max(o.move_in) as since from silver.occupancies o
  where o.org_id = u.org_id and o.unit_id = u.unit_id and o.move_in <= current_date
) c
cross join lateral (
  select count(*)::int as leads, max(l.received_on) as last_lead_on from silver.leads l
  where l.org_id = u.org_id and l.unit_id = u.unit_id and (c.since is null or l.received_on > c.since)
) l
cross join lateral (
  -- A showing still ahead is "next", not one of the showings so far.
  select count(*) filter (where s.showing_at <= now())::int as showings,
         count(*) filter (where s.showing_at <= now() and s.status = 'Completed')::int as showings_completed,
         count(*) filter (where s.showing_at <= now() and s.status = 'Canceled')::int as showings_canceled,
         max(s.showing_at) filter (where s.showing_at <= now()) as last_showing_at,
         min(s.showing_at) filter (where s.showing_at > now() and s.status is distinct from 'Canceled') as next_showing_at
  from silver.showings s
  where s.org_id = u.org_id and s.unit_id = u.unit_id and (c.since is null or s.showing_at::date > c.since)
) s
cross join lateral (
  select count(*)::int as applications,
         count(*) filter (where coalesce(a.status, '') not in ('Canceled', 'Denied', 'Converted'))::int as applications_open,
         count(*) filter (where a.screened_on is not null)::int as applications_screened,
         count(*) filter (where a.status = 'Converted' or a.application_status = 'Approved')::int as applications_approved
  from silver.applications a
  where a.org_id = u.org_id and a.unit_id = u.unit_id and (c.since is null or a.received_on > c.since)
) a
where u.rent_roll_status ~ '^(Vacant|Notice)' or a.applications_open > 0;

grant select on silver.showings, gold.leasing_funnel to ream_app, ream_worker;
