-- Account mapping: each organization says what its own account numbers mean. Made-up charts only.
begin;
create extension if not exists pgtap;
grant usage on schema extensions to ream_app;
select plan(18);

select app.create_org('map-a', 'Map A') as a, app.create_org('map-b', 'Map B') as b \gset

create function pg_temp.import(p_org uuid, p_report text, p_scope text, p_rows jsonb) returns void language plpgsql as $$
declare
  run bigint;
begin
  insert into bronze.sync_runs (org_id, report, scope, params, status) values (p_org, p_report, p_scope, '{}', 'ok') returning id into run;
  insert into bronze.appfolio_report_rows (org_id, report, scope, row_hash, payload, first_seen_run_id, last_seen_run_id)
  select p_org, p_report, p_scope, md5(r::text), r, run, run from jsonb_array_elements(p_rows) r;
end $$;

-- A numbering of its own, the same in both organizations so their mappings can disagree about it.
select pg_temp.import(o, 'chart_of_accounts', '', '[
  {"gl_account_id":"1","number":"10100","account_name":"Bank One","account_type":"Cash"},
  {"gl_account_id":"2","number":"40000","account_name":"Residential","account_type":"Income"},
  {"gl_account_id":"3","number":"40100","account_name":"Subsidy","account_type":"Income"},
  {"gl_account_id":"4","number":"80100","account_name":"Bank Charges A","account_type":"Expense"},
  {"gl_account_id":"5","number":"12500","account_name":"Held By Lender","account_type":"Asset"},
  {"gl_account_id":"6","number":"20500","account_name":"Owed To Manager","account_type":"Liability"},
  {"gl_account_id":"7","number":"51000","account_name":"Water","account_type":"Expense"}]')
from unnest(array[:'a', :'b']::uuid[]) o;
select pg_temp.import(o, 'general_ledger', '2000-01', '[
  {"txn_id":"1","txn_detail_id":"1","account_id":"4","property_id":"1","post_date":"2000-01-05","debit":"300.00"},
  {"txn_id":"1","txn_detail_id":"2","account_id":"1","property_id":"1","post_date":"2000-01-05","credit":"300.00"},
  {"txn_id":"2","txn_detail_id":"3","account_id":"7","property_id":"1","post_date":"2000-01-06","debit":"40.00"},
  {"txn_id":"2","txn_detail_id":"4","account_id":"6","property_id":"1","post_date":"2000-01-06","credit":"40.00"},
  {"txn_id":"3","txn_detail_id":"5","account_id":"5","property_id":"1","post_date":"2000-01-07","debit":"500.00"},
  {"txn_id":"3","txn_detail_id":"6","account_id":"1","property_id":"1","post_date":"2000-01-07","credit":"500.00"}]')
from unnest(array[:'a', :'b']::uuid[]) o;
select pg_temp.import(o, 'property_directory', '', '[{"property_id":"1","property_name":"Example Building","units":"1"}]')
from unnest(array[:'a', :'b']::uuid[]) o;
select pg_temp.import(o, 'unit_directory', '', '[{"unit_id":"1","property_id":"1","unit_name":"unit-101","unit_address":"1 Example St 101"}]')
from unnest(array[:'a', :'b']::uuid[]) o;
select pg_temp.import(o, 'resident_financial_activity', '2000-01', '[
  {"property_name":"","unit_name":"unit-101","unit_address":"1 Example St 101","occupancy_name":"Ada Example","account":"40000 - Residential","sum_charges":"700.00","sum_payments":"-700.00"},
  {"property_name":"","unit_name":"unit-101","unit_address":"1 Example St 101","occupancy_name":"Ada Example","account":"40100 - Subsidy","sum_charges":"300.00","sum_payments":"-200.00"}]')
from unnest(array[:'a', :'b']::uuid[]) o;
select silver.refresh_all(:'a');
select silver.refresh_all(:'b');

select is((select count(*)::int from app.account_mapping where org_id in (:'a', :'b')), 0, 'a new organization starts with no mapping');
select is_empty('select 1 from app.cost_type_rule_defaults where match_field = ''account_number''', 'and no rule that assumes a numbering');
select results_eq(format('select count(*)::int from gold.rent_ledger where org_id = %L union all select count(*)::int from gold.cash_balance_monthly where org_id = %L', :'a', :'a'),
  array[0, 0], 'with nothing mapped there is no rent ledger and no cash balance');

set role ream_app;
select set_config('app.org_id', :'a', true) \g /dev/null
insert into app.account_mapping (account_number, role, expense_group) values
  ('10100', 'operating_cash', null), ('40000', 'rent_income', null), ('40100', 'rent_income', null),
  ('80100', 'interest', null), ('12500', 'escrow', null), ('20500', 'card_payable', null), ('51000', null, 'utilities');
select lives_ok('select silver.refresh_accounts()', 'the app may rebuild its own organization after mapping');

select results_eq('select number, account_class, expense_group from silver.accounts order by number',
  $$ values ('10100', 'cash', null), ('12500', 'mortgage_escrow', null), ('20500', 'balance_sheet', null), ('40000', 'rent_income', null),
            ('40100', 'rent_income', null), ('51000', 'operating_expense', 'utilities'), ('80100', 'debt_interest', null) $$,
  'the mapping decides the class, over the AppFolio type');
select results_eq('select role, balance from gold.cash_balance_monthly order by role',
  $$ values ('escrow', 500.00::numeric), ('operating_cash', -800.00::numeric) $$, 'cash balances follow the mapped accounts');
select results_eq('select charges, paid from gold.rent_ledger', $$ values (1000.00::numeric, 900.00::numeric) $$,
  'two rent accounts make one ledger row per tenant and month');
select results_eq('select account_number, paid_via from gold.cost_lines order by account_number',
  $$ values ('12500', 'Operating cash'), ('51000', 'Management company card'), ('80100', 'Operating cash') $$,
  'how a cost was paid follows the mapped accounts');

select throws_ok($$ insert into app.account_mapping (account_number, role) values ('1', 'owner') $$, '23514', null, 'an unknown role is refused');
select throws_ok($$ insert into app.account_mapping (account_number) values ('1') $$, '23514', null, 'as is a row that says nothing');
select throws_ok(format('insert into app.account_mapping (org_id, account_number, role) values (%L, %L, %L)', :'b', '10100', 'loan'),
  '42501', null, 'A cannot map B''s accounts');

-- B reuses the same numbers for other things.
select set_config('app.org_id', :'b', true) \g /dev/null
select is_empty('select * from app.account_mapping', 'B does not see A''s mapping');
insert into app.account_mapping (account_number, role) values ('10100', 'reserve_cash'), ('40000', 'parking_income');
update app.account_mapping set role = 'deposit_cash' where account_number = '10100';
delete from app.account_mapping where account_number = '20500';
select silver.refresh_accounts();
select results_eq($$ select number, account_class from silver.accounts where number in ('10100', '40000', '80100') order by number $$,
  $$ values ('10100', 'cash'), ('40000', 'other_income'), ('80100', 'operating_expense') $$, 'B''s numbers mean what B says');
select results_eq('select expense_group from silver.accounts where number = ''51000''', array['other_operating'], 'an expense with no group is Other operating');
select results_eq('select role from gold.cash_balance_monthly', array['deposit_cash'], 'and B''s balances are its own');

select set_config('app.org_id', :'a', true) \g /dev/null
select is((select count(*)::int from app.account_mapping), 7, 'B''s changes left A''s mapping alone');
select results_eq($$ select account_class from silver.accounts where number = '40000' $$, array['rent_income'], 'and A''s classes');

select set_config('app.org_id', '', true) \g /dev/null
select throws_ok('select silver.refresh_accounts()', 'P0001', 'app.org_id is not set', 'a rebuild needs an organization');
reset role;

select * from finish(true);
rollback;
