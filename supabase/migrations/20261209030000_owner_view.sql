-- The owner view: the newest delinquency snapshot, and the notes written for the owners.

-- AppFolio's delinquency report, as of the newest day each property group was imported. The newest day comes from the
-- runs, not the rows: a day on which nobody owed anything has a run and no rows.
create view silver.delinquency with (security_invoker = true) as
select silver.big(r.payload->>'property_id') as property_id,
       silver.big(r.payload->>'unit_id') as unit_id,
       silver.big(r.payload->>'occupancy_id') as occupancy_id,
       r.payload->>'unit' as unit_name,
       r.payload->>'name' as tenant_name,
       r.payload->>'tenant_status' as tenant_status,
       nullif(r.payload->>'tags', '') as tags,
       silver.money(r.payload->>'amount_receivable') as amount_receivable,
       silver.money(r.payload->>'00_to30') as d0_30,
       silver.money(r.payload->>'30_plus') as d30_plus,
       silver.money(r.payload->>'deposit') as deposit,
       silver.dt(r.payload->>'last_payment') as last_payment_on,
       r.scope::date as as_of,
       r.org_id
from bronze.current_rows r
join (
  select org_id, (params #>> '{properties,property_groups_ids,0}')::int as group_id, max(scope) as scope
  from bronze.sync_runs
  where report = 'delinquency' and status = 'ok'
  group by org_id, (params #>> '{properties,property_groups_ids,0}')::int
) newest on newest.org_id = r.org_id and newest.group_id is not distinct from r.group_id and newest.scope = r.scope
where r.report = 'delinquency';

grant select on silver.delinquency to ream_app;

-- What no report can say. A note is about a property group, a building or one unit, and stays on the owner view until
-- it is marked done.
create table app.owner_notes (
  org_id      uuid not null default app.current_org_id() references app.orgs (id) on delete cascade,
  id          bigint generated always as identity,
  section     text not null check (section in ('cash', 'updates', 'delinquency', 'leasing', 'maintenance')),
  group_id    int,
  property_id bigint,
  unit_id     bigint,
  body        text not null check (body <> '' and length(body) <= 2000),
  created_at  timestamptz not null default now(),
  done_at     timestamptz,
  primary key (org_id, id),
  check (num_nonnulls(group_id, property_id) = 1),
  check (unit_id is null or property_id is not null)
);
comment on table app.owner_notes is 'Written commentary on the owner view (/owner). Private: it can name people.';

alter table app.owner_notes enable row level security;
revoke all on app.owner_notes from anon, authenticated;
create policy org_isolation on app.owner_notes
  using (org_id = (select app.current_org_id())) with check (org_id = (select app.current_org_id()));
grant select, insert, update on app.owner_notes to ream_app;
