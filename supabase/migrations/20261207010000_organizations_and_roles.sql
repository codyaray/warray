-- Multi-tenancy and roles. An "organization" is one customer of REAM (not a renter).
--
-- Isolation has one mechanism, so existing queries and views need no per-organization filters:
--   1. every stored row carries org_id, and row-level security shows only the rows of app.current_org_id()
--   2. every view is security_invoker, so row-level security applies through it
--   3. the app runs each transaction as the role ream_app (which cannot bypass row-level security) with app.org_id set
-- With app.org_id unset, ream_app sees nothing. The table owner (migrations, scripts) bypasses row-level security, so
-- anything run as the owner must filter by org_id itself.
--
-- Materialized views cannot have row-level security, so the six of them become tables that are rebuilt per organization
-- from a `<name>_source` view.

set local search_path = '';

-- ---------------------------------------------------------------- keep the current definitions

-- Every materialized view and every view built on one, found in the catalog so that one added by an earlier migration
-- is converted too. depth orders them: a view is always deeper than what it reads.
create temporary table old_views on commit drop as
with recursive deps as (
  select distinct r.ev_class as child, d.refobjid as parent
  from pg_catalog.pg_depend d
  join pg_catalog.pg_rewrite r on r.oid = d.objid
  where d.classid = 'pg_catalog.pg_rewrite'::regclass and d.refclassid = 'pg_catalog.pg_class'::regclass and r.ev_class <> d.refobjid
), tree as (
  select c.oid, 0 as depth from pg_catalog.pg_class c where c.relkind = 'm' and c.relnamespace::regnamespace::text in ('silver', 'gold')
  union all
  select deps.child, tree.depth + 1 from tree join deps on deps.parent = tree.oid
)
select c.oid::regclass::text as name, c.relkind = 'm' as is_materialized, max(tree.depth) as depth,
       rtrim(pg_catalog.pg_get_viewdef(c.oid), ';') as def,
       (select coalesce(array_agg(pg_catalog.pg_get_indexdef(i.indexrelid)), '{}') from pg_catalog.pg_index i where i.indrelid = c.oid) as indexes
from tree join pg_catalog.pg_class c on c.oid = tree.oid
group by c.oid, c.relkind;

-- No cascade: anything this missed stops the migration instead of being dropped silently.
do $$
declare
  v record;
begin
  for v in select * from pg_temp.old_views order by depth desc, name loop
    execute format('drop %s %s', case when v.is_materialized then 'materialized view' else 'view' end, v.name);
  end loop;
end $$;

-- ---------------------------------------------------------------- organizations, users, memberships

create table app.orgs (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]*$'),
  name       text not null,
  created_at timestamptz not null default now()
);

create table app.users (
  id         uuid primary key default gen_random_uuid(),
  email      text not null unique check (email = lower(email)),
  created_at timestamptz not null default now()
);

-- A person can hold several roles in one organization, and belong to several organizations.
-- The permissions behind each role are in src/lib/auth/permissions.ts.
create table app.memberships (
  org_id     uuid not null references app.orgs (id) on delete cascade,
  user_id    uuid not null references app.users (id) on delete cascade,
  role       text not null check (role in ('admin', 'property_manager', 'asset_manager', 'accountant', 'leasing_agent')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id, role)
);
create index memberships_user_idx on app.memberships (user_id);

create function app.current_org_id() returns uuid language sql stable set search_path = '' as
$$ select nullif(current_setting('app.org_id', true), '')::uuid $$;

-- The organization that takes over everything imported before organizations existed.
insert into app.orgs (slug, name) values ('default', 'Default organization');

-- ---------------------------------------------------------------- org_id on every stored row

do $$
declare
  t text;
  first_org uuid := (select id from app.orgs where slug = 'default');
begin
  foreach t in array array['bronze.sync_runs', 'bronze.appfolio_report_rows', 'app.property_inputs', 'app.settings',
                           'app.property_groups', 'app.job_names', 'app.cost_type_rules'] loop
    execute format('alter table %s add column org_id uuid references app.orgs (id) on delete cascade', t);
    execute format('update %s set org_id = %L', t, first_org);
    execute format('alter table %s alter column org_id set not null, alter column org_id set default app.current_org_id()', t);
  end loop;
end $$;

-- Keys that were unique in one account are only unique within an organization.
alter table bronze.appfolio_report_rows drop constraint appfolio_report_rows_report_scope_row_hash_key;
alter table bronze.appfolio_report_rows add constraint appfolio_report_rows_org_row_key unique (org_id, report, scope, row_hash);
drop index bronze.appfolio_report_rows_report_idx;
create index appfolio_report_rows_report_idx on bronze.appfolio_report_rows (org_id, report, scope);
create index sync_runs_org_idx on bronze.sync_runs (org_id, report, scope);

alter table app.property_inputs drop constraint property_inputs_pkey, add primary key (org_id, property_id);
alter table app.settings drop constraint settings_pkey, add primary key (org_id, key);
alter table app.property_groups drop constraint property_groups_pkey, add primary key (org_id, group_id);
drop index app.property_groups_one_default;
create unique index property_groups_one_default on app.property_groups (org_id) where is_default;
alter table app.job_names drop constraint job_names_pkey, add primary key (org_id, job_key);
create index cost_type_rules_org_idx on app.cost_type_rules (org_id, priority);

create or replace view bronze.current_rows as
select r.report, r.scope, r.payload, r.first_seen_at, r.last_seen_at, l.group_id
from bronze.appfolio_report_rows r
join (
  select org_id, report, scope, max(id) as run_id,
         (params #>> '{properties,property_groups_ids,0}')::int as group_id
  from bronze.sync_runs
  where status = 'ok'
  group by org_id, report, scope, (params #>> '{properties,property_groups_ids,0}')::int
) l on l.org_id = r.org_id and l.report = r.report and l.scope = r.scope and r.last_seen_run_id = l.run_id;

-- ---------------------------------------------------------------- rebuild the former materialized views

-- The derived tables, in the order they must be rebuilt.
create table silver.derived_tables (
  name     text primary key,
  position int not null
);

do $$
declare
  v record;
  idx text;
begin
  for v in select * from pg_temp.old_views order by depth, name loop
    if not v.is_materialized then
      execute format('create view %s as %s', v.name, v.def);
      continue;
    end if;
    execute format('create view %s_source as %s', v.name, v.def);
    execute format('create table %1$s as select s.*, app.current_org_id() as org_id from %1$s_source s with no data', v.name);
    execute format('alter table %s alter column org_id set not null, alter column org_id set default app.current_org_id()', v.name);
    execute format('alter table %s add foreign key (org_id) references app.orgs (id) on delete cascade', v.name);
    -- The same indexes as before, each led by org_id.
    foreach idx in array v.indexes loop
      execute replace(idx, 'USING btree (', 'USING btree (org_id, ');
    end loop;
    execute format('create index on %s (org_id)', v.name);
    insert into silver.derived_tables (name, position) values (v.name, (select count(*) from silver.derived_tables));
  end loop;
end $$;

-- ---------------------------------------------------------------- defaults for a new organization

create table app.setting_defaults (key text primary key, value numeric, note text);
insert into app.setting_defaults (key, value, note) values
  ('cap_rate_low', 6.0, 'Chicago multifamily cap rate, low (Northmarq 2026)'),
  ('cap_rate_high', 6.8, 'Chicago multifamily cap rate, high (Matthews/CoStar 2026)'),
  ('target_ltv', 75, 'Typical agency small-loan LTV ceiling is 75-80%'),
  ('target_dscr', 1.25, 'Typical lender minimum DSCR'),
  ('market_rate', null, 'Current refinance rate to test against; blank until you enter one'),
  ('expense_increase_ratio',        1.5,  'Expense increases: flag when the last 3 months run at least this multiple of the 12 before'),
  ('expense_increase_min_monthly',  250,  'Expense increases: and at least this many dollars a month more'),
  ('expense_new_account_min_monthly', 1000, 'Expense increases: a brand-new account is flagged above this many dollars a month'),
  ('repeat_request_min',            4,    'Repeat maintenance: units with at least this many resident requests in 12 months'),
  ('repeat_system_min_requests',    6,    'Repeat systems: at least this many requests for one system at one building in 2 years'),
  ('repeat_system_min_months',      4,    'Repeat systems: spread over at least this many months'),
  ('capex_repeat_min_bills',        3,    'Repairs vs capex: at least this many bills in one repair account at one building in 2 years'),
  ('capex_repeat_min_total',        3000, 'Repairs vs capex: and at least this many dollars'),
  ('anomaly_min_amount',            3000, 'Watch list: a monthly cost group must exceed this to be flagged'),
  ('anomaly_ratio',                 2.5,  'Watch list: and exceed this multiple of the building''s usual month'),
  ('job_suggest_min_total',         1000, 'Jobs: smallest cluster of unlinked bills shown as a suggested job'),
  ('job_work_order_min_total',      250,  'Jobs: smallest work-order job listed'),
  ('history_since_year',            2025, 'First calendar year the job and bill lists reach back to'),
  ('appreciation_rate', null, 'Assumed yearly appreciation, percent of value'),
  ('land_share', null, 'Land share of purchase price, percent (not depreciable)'),
  ('tax_rate', null, 'Owners'' marginal income tax rate, percent');

create table app.cost_type_rule_defaults (
  priority    int not null,
  match_field text not null,
  pattern     text not null,
  cost_type   text not null,
  note        text
);
insert into app.cost_type_rule_defaults (priority, match_field, pattern, cost_type, note) values
  (10, 'description',    '(real estate|property)[ -]?tax(es)?\b',               'Property tax',               'Wording in the transaction description'),
  (11, 'description',    '\binsurance\b',                                       'Insurance',                  'Wording in the transaction description'),
  (20, 'account_name',   'property tax|real estate tax',                        'Property tax',               null),
  (21, 'account_name',   'insurance',                                           'Insurance',                  null),
  (30, 'account_class',  '^debt_interest$',                                     'Mortgage interest',          null),
  (31, 'account_class',  '^debt_principal$',                                    'Mortgage principal',         null),
  (32, 'account_class',  '^mortgage_escrow$',                                   'Mortgage escrow deposit',    'The escrow share of a mortgage payment; held by the lender for tax and insurance'),
  (40, 'account_name',   '^water',                                              'Water',                      null),
  (41, 'account_name',   'electric(ity)?$|^electric$',                          'Electricity',                'Account named Electricity, not Electric Work'),
  (42, 'account_name',   '^gas$|natural gas',                                   'Gas',                        null),
  (43, 'account_name',   'garbage|recycling|trash',                             'Garbage & recycling',        null),
  (50, 'expense_group',  '^unit_turns$',                                        'Unit turn',                  null),
  (55, 'account_number', '^7',                                                  'Capital & improvements',     'Accounts numbered 7xxx; check these are really capital'),
  (56, 'account_name',   'capital|improvement',                                 'Capital & improvements',     null),
  (60, 'expense_group',  '^management_and_leasing$',                            'Management & leasing',       null),
  (61, 'expense_group',  '^professional_and_admin$',                            'Professional & admin',       null),
  (70, 'expense_group',  '^repairs_and_maintenance$',                           'Repairs & maintenance',      null),
  (80, 'account_class',  '^owner_distribution$',                                'Owner distributions',        'Not a cost of operating; shown apart'),
  (90, 'expense_group',  '^other_operating$',                                   'Other operating',            null);

create function app.create_org(p_slug text, p_name text) returns uuid language plpgsql set search_path = '' as $$
declare
  new_id uuid;
begin
  insert into app.orgs (slug, name) values (p_slug, p_name) returning id into new_id;
  insert into app.settings (org_id, key, value, note) select new_id, key, value, note from app.setting_defaults;
  insert into app.cost_type_rules (org_id, priority, match_field, pattern, cost_type, note)
    select new_id, priority, match_field, pattern, cost_type, note from app.cost_type_rule_defaults;
  return new_id;
end $$;

-- ---------------------------------------------------------------- roles, grants, row-level security

do $$
begin
  -- Roles belong to the whole database server, so another database on it may have created them already.
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'ream_app') then create role ream_app nologin; end if;
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'ream_worker') then create role ream_worker nologin; end if;
end $$;
grant ream_app, ream_worker to current_user;

do $$
declare
  r record;
begin
  for r in select schemaname, viewname from pg_catalog.pg_views where schemaname in ('bronze', 'silver', 'gold', 'app') loop
    execute format('alter view %I.%I set (security_invoker = true)', r.schemaname, r.viewname);
  end loop;
  for r in select schemaname, tablename from pg_catalog.pg_tables where schemaname in ('bronze', 'silver', 'gold', 'app') loop
    execute format('alter table %I.%I enable row level security', r.schemaname, r.tablename);
    execute format('revoke all on %I.%I from anon, authenticated', r.schemaname, r.tablename);
    -- Tables without org_id (users, the defaults) get no policy: only the owner can read them. orgs is handled below.
    if exists (select 1 from information_schema.columns c where c.table_schema = r.schemaname and c.table_name = r.tablename and c.column_name = 'org_id') then
      execute format('create policy org_isolation on %I.%I using (org_id = (select app.current_org_id())) with check (org_id = (select app.current_org_id()))', r.schemaname, r.tablename);
    end if;
  end loop;
end $$;
create policy org_isolation on app.orgs for select using (id = (select app.current_org_id()));

grant usage on schema bronze, silver, gold, app to ream_app, ream_worker;
grant select on all tables in schema bronze, silver, gold to ream_app, ream_worker;
grant select on app.orgs, app.memberships, app.property_inputs, app.settings, app.property_groups, app.job_names, app.cost_type_rules to ream_app, ream_worker;
grant insert, update on app.property_inputs to ream_app;
grant update on app.settings to ream_app;
grant insert, delete on app.cost_type_rules to ream_app;
grant insert, update, delete on app.job_names to ream_app;
do $$
declare
  t record;
begin
  for t in select name from silver.derived_tables loop
    execute format('grant insert, delete, maintain on %s to ream_worker', t.name);
  end loop;
end $$;

-- Who is signing in, before an organization is chosen. These run as the owner on purpose.
create function app.memberships_for(p_email text)
returns table (org_id uuid, org_slug text, org_name text, role text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.slug, o.name, m.role
  from app.users u
  join app.memberships m on m.user_id = u.id
  join app.orgs o on o.id = m.org_id
  where u.email = lower(p_email)
  order by o.name, m.role
$$;

-- Local operator mode only (no sign-in yet): see src/lib/auth/session.ts.
create function app.list_orgs()
returns table (org_id uuid, org_slug text, org_name text)
language sql stable security definer set search_path = '' as
$$ select id, slug, name from app.orgs order by created_at, name $$;

revoke execute on function app.memberships_for(text), app.list_orgs(), app.create_org(text, text) from public;
grant execute on function app.memberships_for(text), app.list_orgs() to ream_app;
grant execute on function app.current_org_id() to ream_app, ream_worker;

-- ---------------------------------------------------------------- guard rail

-- `create or replace view` drops security_invoker, which would show every organization's rows through that view. The app
-- refuses to start while this returns anything, and the database test asserts it is empty.
create function app.tenancy_violations() returns table (object text, problem text) language sql stable set search_path = '' as $$
  select c.oid::regclass::text,
         case c.relkind when 'v' then 'view is not security_invoker' when 'm' then 'materialized views cannot be isolated' else 'row-level security is off' end
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('bronze', 'silver', 'gold', 'app')
    and ((c.relkind = 'v' and not coalesce(c.reloptions @> array['security_invoker=true'], false))
      or c.relkind = 'm'
      or (c.relkind in ('r', 'p') and not c.relrowsecurity))
$$;
revoke execute on function app.tenancy_violations() from public;
grant execute on function app.tenancy_violations() to ream_app;

-- ---------------------------------------------------------------- rebuilding derived tables

-- Runs as ream_worker, so row-level security limits both the delete and the source views to one organization.
-- Nested loops are off: the planner expects one row from the JSON-backed views and then loops over thousands.
create function silver.rebuild(p_org uuid, p_from int default 0) returns void
language plpgsql security definer set search_path = '' set enable_nestloop = off as $$
declare
  t record;
  previous text := current_setting('app.org_id', true);
begin
  perform set_config('app.org_id', p_org::text, true);
  perform pg_advisory_xact_lock(hashtext('rebuild:' || p_org::text)); -- two rebuilds must not both insert
  for t in select name from silver.derived_tables where position >= p_from order by position loop
    execute format('delete from %s', t.name);
    execute format('insert into %1$s select s.*, app.current_org_id() from %1$s_source s', t.name);
    execute format('analyze %s', t.name); -- the next table in the list reads this one
  end loop;
  perform set_config('app.org_id', coalesce(previous, ''), true);
end $$;

-- derived_tables is a list of table names, the same for every organization.
create policy everyone_reads on silver.derived_tables for select using (true);

grant create on schema silver to ream_worker; -- needed to hand over ownership, taken back below
alter function silver.rebuild(uuid, int) owner to ream_worker;
revoke create on schema silver from ream_worker;
revoke execute on function silver.rebuild(uuid, int) from public;

-- After an import: every organization, or just one. Owner only.
drop function silver.refresh_all();
create function silver.refresh_all(p_org uuid default null) returns void language plpgsql set search_path = '' as $$
declare
  o record;
begin
  for o in select id from app.orgs where p_org is null or id = p_org loop
    perform silver.rebuild(o.id);
  end loop;
end $$;
revoke execute on function silver.refresh_all(uuid) from public;

-- The one rebuild the app itself may ask for (after cost-type rules change): its own organization, cost lines onward.
create function gold.refresh_cost_lines() returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.current_org_id() is null then raise exception 'app.org_id is not set'; end if;
  perform silver.rebuild(app.current_org_id(), (select position from silver.derived_tables where name = 'gold.cost_lines'));
end $$;
revoke execute on function gold.refresh_cost_lines() from public;
grant execute on function gold.refresh_cost_lines() to ream_app;
grant execute on function silver.rebuild(uuid, int) to current_user;

analyze bronze.sync_runs;
analyze bronze.appfolio_report_rows;
select silver.refresh_all();
