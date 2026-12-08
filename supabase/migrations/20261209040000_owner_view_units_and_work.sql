-- A unit being evicted is one to fill, and a work order says what the work is.

-- One row per unit to fill (vacant, on notice, being evicted, or with an application still open). Leads and applications count from
-- the last tenancy's move-in; showings count if booked after it.
create or replace view gold.leasing_funnel with (security_invoker = true) as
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
  where s.org_id = u.org_id and s.unit_id = u.unit_id and (c.since is null or s.booked_at::date > c.since)
) s
cross join lateral (
  select count(*)::int as applications,
         count(*) filter (where coalesce(a.status, '') not in ('Canceled', 'Denied', 'Converted'))::int as applications_open,
         count(*) filter (where a.screened_on is not null)::int as applications_screened,
         count(*) filter (where a.status = 'Converted' or a.application_status = 'Approved')::int as applications_approved
  from silver.applications a
  where a.org_id = u.org_id and a.unit_id = u.unit_id and (c.since is null or a.received_on > c.since)
) a
where u.rent_roll_status ~ '^(Vacant|Notice|Evict)' or a.applications_open > 0;

-- Appended last: a view's existing columns cannot move.
create or replace view silver.work_orders with (security_invoker = true) as
select silver.big(payload->>'work_order_id') as work_order_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       payload->>'status' as status,
       payload->>'priority' as priority,
       payload->>'work_order_type' as work_order_type,
       silver.dt(payload->>'created_at') as created_on,
       silver.dt(payload->>'completed_on') as completed_on,
       silver.dt(payload->>'work_completed_on') as work_done_on,
       silver.dt(payload->>'canceled_on') as canceled_on,
       silver.big(payload->>'vendor_id') as vendor_id,
       silver.money(payload->>'amount') as amount,
       silver.big(payload->>'unit_turn_id') as unit_turn_id,
       payload->>'work_order_issue' as issue,
       silver.big(payload->>'occupancy_id') as occupancy_id,
       org_id,
       coalesce(nullif(payload->>'job_description', ''), nullif(payload->>'service_request_description', '')) as description
from bronze.current_rows where report = 'work_order';
