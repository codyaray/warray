-- Organization isolation. Two made-up organizations that reuse the same AppFolio ids, as two real accounts would.
begin;
create extension if not exists pgtap;
-- `supabase test db` installs pgtap in the extensions schema; the assertions below also run as ream_app. Rolled back.
grant usage on schema extensions to ream_app, ream_auth;
grant ream_auth to current_user; -- so the test can act as it
select plan(37);

select app.create_org('test-a', 'Test A') as a, app.create_org('test-b', 'Test B') as b \gset

create function pg_temp.import(p_org uuid, p_report text, p_payload jsonb) returns void language plpgsql as $$
declare
  run bigint;
begin
  insert into bronze.sync_runs (org_id, report, params, status) values (p_org, p_report, '{}', 'ok') returning id into run;
  insert into bronze.appfolio_report_rows (org_id, report, row_hash, payload, first_seen_run_id, last_seen_run_id)
  values (p_org, p_report, md5(p_payload::text), p_payload, run, run);
end $$;

-- The same chart of accounts and ledger row in both: identical source rows must not collide.
select pg_temp.import(o, 'chart_of_accounts', '{"gl_account_id":"1","number":"6171","account_name":"Water","account_type":"Expense"}')
from unnest(array[:'a', :'b']::uuid[]) o;
select pg_temp.import(o, 'general_ledger', '{"txn_id":"1","txn_detail_id":"1","account_id":"1","property_id":"1","post_date":"2000-01-01","debit":"100.00"}')
from unnest(array[:'a', :'b']::uuid[]) o;
select pg_temp.import(:'a', 'property_directory', '{"property_id":"1","property_name":"A Building","units":"2"}');
select pg_temp.import(:'b', 'property_directory', '{"property_id":"1","property_name":"B Building","units":"4"}');
-- The unit report can leave the building name blank.
select pg_temp.import(o, 'unit_directory', '{"unit_id":"1","property_id":"1","property_name":"","unit_name":"unit-101","unit_address":"1 Example St 101"}')
from unnest(array[:'a', :'b']::uuid[]) o;
-- The tenant ledger can leave it blank too: the unit address places the row.
select pg_temp.import(o, 'resident_financial_activity', '{"property_name":"","unit_name":"unit-101","unit_address":"1 Example St 101","occupancy_name":"Ada Example","account":"4100 - Rent","sum_charges":"100.00"}')
from unnest(array[:'a', :'b']::uuid[]) o;
-- Tenant ledger rows are imported one month at a time; the scope is the month.
update bronze.sync_runs set scope = '2000-01' where report = 'resident_financial_activity' and org_id in (:'a', :'b');
update bronze.appfolio_report_rows set scope = '2000-01' where report = 'resident_financial_activity' and org_id in (:'a', :'b');
-- Each organization maps its own accounts; here both use the same numbers differently.
insert into app.account_mapping (org_id, account_number, role, expense_group)
values (:'a', '4100', 'rent_income', null), (:'a', '6171', null, 'utilities'), (:'b', '4100', 'rent_income', null), (:'b', '6171', null, 'repairs_and_maintenance');
select silver.refresh_all(:'a');
select silver.refresh_all(:'b');

select is_empty('select * from app.tenancy_violations()', 'every table has row-level security and every view is security_invoker');

set role ream_app;
select set_config('app.org_id', '', true) \g /dev/null
select is((select count(*)::int from silver.properties), 0, 'no organization set: nothing from views');
select is((select count(*)::int from silver.gl_lines), 0, 'no organization set: nothing from derived tables');
select is((select count(*)::int from bronze.appfolio_report_rows), 0, 'no organization set: nothing from Bronze');

select set_config('app.org_id', :'a', true) \g /dev/null
select results_eq('select property_name from silver.properties', array['A Building'], 'A sees only its property');
select results_eq('select property_name from silver.units', array['A Building'], 'a unit with no building name takes its own organization''s property name');
select results_eq('select property_name, charges from gold.rent_ledger', $$ values ('A Building'::text, 100.00::numeric) $$, 'rent with no building name is placed by unit address, once');
select is((select count(*)::int from gold.pnl_monthly), 1, 'metrics through views and derived tables hold one organization');
select is((select sum(amount) from gold.pnl_monthly), 100::numeric, 'and are not doubled by the other organization');
select is((select count(*)::int from app.orgs), 1, 'A cannot list other organizations');
select results_eq('select account_number, expense_group from app.account_mapping order by 1', $$ values ('4100', null), ('6171', 'utilities') $$, 'A sees only its account mapping');
select results_eq('select expense_group from gold.pnl_monthly', array['utilities'], 'and its figures follow it');

select throws_ok(
  format('insert into app.job_names (org_id, job_key, name) values (%L, %L, %L)', :'b', 'wo:1', 'x'),
  '42501', null, 'A cannot write into B');
update app.settings set value = 99 where key = 'target_ltv';
update app.account_mapping set expense_group = 'unit_turns' where account_number = '6171';
select lives_ok($$ select silver.refresh_accounts() $$, 'the app may rebuild its own accounts after mapping them');
select lives_ok($$ select gold.refresh_cost_lines() $$, 'the app may rebuild its own cost lines');
select throws_ok(format('select silver.rebuild(%L)', :'b'), '42501', null, 'but not anyone else''s derived tables');
select throws_ok('select app.create_org(''test-c'', ''C'')', '42501', null, 'nor create organizations');

-- Settings: members and the name, each limited to the current organization.
select app.add_member('Ada@Example.com', 'admin');
select app.add_member('ada@example.com', 'accountant');
select results_eq('select email, role from app.org_members()',
  $$ values ('ada@example.com', 'accountant'), ('ada@example.com', 'admin') $$, 'A adds a member with two roles, stored once');
select is(app.remove_member('ada@example.com', 'admin'), false, 'the only admin cannot be removed');
select is(app.remove_member('ada@example.com', 'accountant'), true, 'another role can');
update app.orgs set name = 'Renamed';
select throws_ok('select * from app.users', '42501', null, 'the app cannot read the user list');

select set_config('app.org_id', :'b', true) \g /dev/null
select is_empty('select * from app.org_members()', 'B does not see A''s members');
select is(app.remove_member('ada@example.com', 'accountant'), true, 'removing in B touches only B');
select results_eq('select name from app.orgs', array['Test B'], 'A''s rename did not touch B');
select results_eq('select property_name from silver.properties', array['B Building'], 'B sees only its property');
select is((select value from app.settings where key = 'target_ltv'), 75::numeric, 'A''s change did not touch B');
select is((select count(*)::int from gold.cost_lines), 1, 'A''s rebuild left B''s cost lines alone');
select results_eq('select expense_group from gold.pnl_monthly', array['repairs_and_maintenance'], 'and A''s mapping change did not touch B');
reset role;

select is(
  (select count(*)::int from app.settings where org_id = :'b'),
  (select count(*)::int from app.setting_defaults),
  'a new organization starts with every default setting');

-- The two logins. ream_app must hold nothing it could switch to, and must not be able to learn another organization's id.
select results_eq(
  $$ select rolname::text collate "default", rolcanlogin, rolsuper or rolbypassrls from pg_roles where rolname in ('ream_app', 'ream_auth') order by 1 $$,
  $$ values ('ream_app', true, false), ('ream_auth', true, false) $$, 'both logins are ordinary roles');
select is_empty(
  $$ select 1 from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname in ('ream_app', 'ream_auth') $$,
  'neither is a member of another role');
analyze bronze.appfolio_report_rows;
set role ream_app;
select throws_ok('select * from app.memberships_for(''ada@example.com'')', '42501', null, 'the app login cannot look up memberships');
select throws_ok('select * from app.memberships_for(''ada@example.com'')', '42501', null, 'nor look up someone''s memberships');
select is_empty($$ select 1 from pg_stats where schemaname = 'bronze' and attname = 'org_id' $$, 'nor read ids from table statistics');
reset role;
set role ream_auth;
select lives_ok('select * from app.memberships_for(''ada@example.com'')', 'the lookup login can');
select throws_ok('select * from bronze.appfolio_report_rows', '42501', null, 'but reads no data');
reset role;

-- `create or replace view` silently drops security_invoker; the guard has to notice.
create or replace view silver.loans as
select silver.big(payload->>'loan_id') as loan_id, silver.big(payload->>'property_id') as property_id, payload->>'vendor' as lender,
       silver.money(payload->>'interest_rate') as interest_rate, silver.dt(payload->>'maturity_date') as maturity_date, org_id
from bronze.current_rows where report = 'loans';
select results_eq('select object from app.tenancy_violations()', array['silver.loans'], 'a replaced view is reported');

select * from finish(true);
rollback;
