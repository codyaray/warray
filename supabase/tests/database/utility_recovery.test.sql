-- Utility recovery: the bill and the back-billing are found by each organization's own rules. Made-up charts only.
begin;
create extension if not exists pgtap;
grant usage on schema extensions to ream_app;
select plan(7);

select app.create_org('rec-a', 'Rec A') as a, app.create_org('rec-b', 'Rec B') as b \gset

create function pg_temp.import(p_org uuid, p_report text, p_scope text, p_rows jsonb) returns void language plpgsql as $$
declare
  run bigint;
begin
  insert into bronze.sync_runs (org_id, report, scope, params, status) values (p_org, p_report, p_scope, '{}', 'ok') returning id into run;
  insert into bronze.appfolio_report_rows (org_id, report, scope, row_hash, payload, first_seen_run_id, last_seen_run_id)
  select p_org, p_report, p_scope, md5(r::text), r, run, run from jsonb_array_elements(p_rows) r;
end $$;

-- The same chart and ledger in both organizations: a bill, a back-billing, and a reimbursement fee and an electric bill
-- that the starting rules must leave out.
select pg_temp.import(o, 'chart_of_accounts', '', '[
  {"gl_account_id":"1","number":"1000","account_name":"Bank","account_type":"Cash"},
  {"gl_account_id":"2","number":"5001","account_name":"Utilities - Water","account_type":"Other Income"},
  {"gl_account_id":"3","number":"5002","account_name":"Utility Reimbursement Fee","account_type":"Other Income"},
  {"gl_account_id":"4","number":"6001","account_name":"Water","account_type":"Expense"},
  {"gl_account_id":"5","number":"6002","account_name":"Sewer","account_type":"Expense"},
  {"gl_account_id":"6","number":"6003","account_name":"Electricity","account_type":"Expense"}]')
from unnest(array[:'a', :'b']::uuid[]) o;
select pg_temp.import(o, 'general_ledger', '2000-01', '[
  {"txn_id":"1","txn_detail_id":"1","account_id":"4","property_id":"1","post_date":"2000-01-05","debit":"300.00"},
  {"txn_id":"1","txn_detail_id":"2","account_id":"1","property_id":"1","post_date":"2000-01-05","credit":"300.00"},
  {"txn_id":"2","txn_detail_id":"3","account_id":"5","property_id":"1","post_date":"2000-01-06","debit":"100.00"},
  {"txn_id":"2","txn_detail_id":"4","account_id":"1","property_id":"1","post_date":"2000-01-06","credit":"100.00"},
  {"txn_id":"3","txn_detail_id":"5","account_id":"1","property_id":"1","post_date":"2000-01-07","debit":"150.00"},
  {"txn_id":"3","txn_detail_id":"6","account_id":"2","property_id":"1","post_date":"2000-01-07","credit":"150.00"},
  {"txn_id":"4","txn_detail_id":"7","account_id":"1","property_id":"1","post_date":"2000-01-08","debit":"20.00"},
  {"txn_id":"4","txn_detail_id":"8","account_id":"3","property_id":"1","post_date":"2000-01-08","credit":"20.00"},
  {"txn_id":"5","txn_detail_id":"9","account_id":"6","property_id":"1","post_date":"2000-01-09","debit":"500.00"},
  {"txn_id":"5","txn_detail_id":"10","account_id":"1","property_id":"1","post_date":"2000-01-09","credit":"500.00"},
  {"txn_id":"6","txn_detail_id":"11","account_id":"4","property_id":"1","post_date":"2000-02-05","debit":"50.00"},
  {"txn_id":"6","txn_detail_id":"12","account_id":"1","property_id":"1","post_date":"2000-02-05","credit":"50.00"}]')
from unnest(array[:'a', :'b']::uuid[]) o;
select silver.refresh_all(:'a');
select silver.refresh_all(:'b');

select is((select count(*)::int from app.utility_recovery_rules where org_id in (:'a', :'b')), 4, 'each new organization starts with a cost rule and a recovery rule');

select results_eq(format('select month::text, property_id, cost, recovered from gold.utility_recovery_monthly where org_id = %L order by month', :'a'),
  $$ values ('2000-01-01', 1::bigint, 400.00::numeric, 150.00::numeric), ('2000-02-01', 1::bigint, 50.00::numeric, 0.00::numeric) $$,
  'water and sewer are the cost, only utilities-water income is recovered; electricity and the reimbursement fee are left out');

-- B changes its rules: the reimbursement fee counts as recovery, electricity as a cost. A is untouched.
update app.utility_recovery_rules set pattern = '^utilit' where org_id = :'b' and kind = 'recovery';
update app.utility_recovery_rules set pattern = '^(water|sewer|electric)' where org_id = :'b' and kind = 'cost';
select results_eq(format('select cost, recovered from gold.utility_recovery_monthly where org_id = %L and month = ''2000-01-01''', :'b'),
  $$ values (900.00::numeric, 170.00::numeric) $$, 'an organization''s own rules decide what counts');
select results_eq(format('select cost, recovered from gold.utility_recovery_monthly where org_id = %L and month = ''2000-01-01''', :'a'),
  $$ values (400.00::numeric, 150.00::numeric) $$, 'and do not change another organization''s figures');

set role ream_app;
select set_config('app.org_id', :'a', true) \g /dev/null
select is((select count(*)::int from app.utility_recovery_rules), 2, 'an organization sees only its own rules');
select is((select sum(cost) from gold.utility_recovery_monthly), 450.00::numeric, 'and only its own figures');
select throws_ok(format('insert into app.utility_recovery_rules (org_id, kind, match_field, pattern) values (%L, ''cost'', ''account_name'', ''x'')', :'b'),
  '42501', null, 'the app cannot write rules; they are changed by a local statement');

select * from finish(true);
rollback;
