-- No view combines organizations, even for a reader that bypasses row-level security.
-- Two made-up organizations with IDENTICAL source rows: for every view and derived table, what the owner reads for one
-- of them (`where org_id = ...`) must be exactly what ream_app sees under row-level security. A join, grouping or window
-- that leaves out org_id pairs the two and fails here. A new view needs rows in these fixtures, or it fails too.
begin;
create extension if not exists pgtap;
select plan(3);

select app.create_org('test-a', 'Test A') as a, app.create_org('test-b', 'Test B') as b \gset

create function pg_temp.import(p_org uuid, p_report text, p_scope text, p_rows jsonb) returns void language plpgsql as $$
declare
  run bigint;
begin
  insert into bronze.sync_runs (org_id, report, scope, params, status) values (p_org, p_report, p_scope, '{}', 'ok') returning id into run;
  insert into bronze.appfolio_report_rows (org_id, report, scope, row_hash, payload, first_seen_run_id, last_seen_run_id)
  select p_org, p_report, p_scope, md5(r::text), r, run, run from jsonb_array_elements(p_rows) r;
end $$;

create temporary table fixtures (report text, scope text, rows jsonb) on commit drop;
insert into fixtures values
  ('chart_of_accounts', '', '[
    {"gl_account_id":"1","number":"1150","account_name":"Operating Cash","account_type":"Cash"},
    {"gl_account_id":"2","number":"4100","account_name":"Rent","account_type":"Income"},
    {"gl_account_id":"3","number":"6072","account_name":"Repairs Labor","account_type":"Expense"},
    {"gl_account_id":"4","number":"4107","account_name":"Utilities - Water","account_type":"Other Income"},
    {"gl_account_id":"5","number":"6173","account_name":"Water","account_type":"Expense"}]'),
  ('general_ledger', '2024-01', '[
    {"txn_id":"1","txn_detail_id":"1","account_id":"3","property_id":"1","post_date":"2024-01-05","debit":"50.00","reference":"100","party_name":"Example Co"},
    {"txn_id":"1","txn_detail_id":"2","account_id":"1","property_id":"1","post_date":"2024-01-05","credit":"50.00"},
    {"txn_id":"2","txn_detail_id":"3","account_id":"2","property_id":"1","post_date":"2024-01-06","credit":"900.00"},
    {"txn_id":"3","txn_detail_id":"4","account_id":"5","property_id":"1","post_date":"2024-01-07","debit":"80.00"},
    {"txn_id":"4","txn_detail_id":"5","account_id":"4","property_id":"1","post_date":"2024-01-08","credit":"60.00"}]'),
  ('property_directory', '', '[{"property_id":"1","property_name":"Example Building","units":"2"}]'),
  ('unit_directory', '', '[
    {"unit_id":"1","property_id":"1","property_name":"","unit_name":"unit-101","unit_address":"1 Example St 101","created_on":"2022-01-01"},
    {"unit_id":"2","property_id":"1","property_name":"Example Building","unit_name":"Garage 1","created_on":"2022-01-01"}]'),
  ('rent_roll', '', '[{"unit_id":"1","status":"Current","occupancy_id":"1","rent":"900.00"}]'),
  ('tenant_directory', '', '[
    {"occupancy_id":"1","unit_id":"1","property_id":"1","move_in":"2022-02-01","move_out":"2024-03-31","rent":"950.00","last_lease_renewal":"2024-02-01","last_rent_increase":"2024-02-01"},
    {"occupancy_id":"2","unit_id":"1","property_id":"1","move_in":"2024-04-01","rent":"1000.00"}]'),
  ('lease_expiration_detail', '', '[{"occupancy_id":"2","unit_id":"1","property_id":"1","lease_expires":"2025-03-31","rent":"1000.00","market_rent":"1050.00","status":"Eligible"}]'),
  ('resident_financial_activity', '2024-01', '[
    {"property_name":"","unit_name":"unit-101","unit_address":"1 Example St 101","occupancy_name":"Ada Example","account":"4100 - Rent","sum_charges":"900.00","sum_payments":"-900.00"}]'),
  ('resident_financial_activity', '2024-02', '[
    {"property_name":"","unit_name":"unit-101","unit_address":"1 Example St 101","occupancy_name":"Ada Example","account":"4100 - Rent","sum_charges":"950.00","sum_payments":"-950.00"}]'),
  ('work_order', '', '[
    {"work_order_id":"1","property_id":"1","unit_id":"1","created_at":"2024-01-01"},
    {"work_order_id":"2","property_id":"1","unit_id":"1","unit_turn_id":"1","created_at":"2024-01-01"}]'),
  ('unit_turn_detail', '', '[{"unit_turn_id":"1","unit_id":"1","property_id":"1","move_out_date":"2024-01-01"}]'),
  ('bill_detail', '2024-01', '[
    {"payable_invoice_detail_id":"1","property_id":"1","work_order_id":"1","account_name":"Repairs Labor","account_number":"6072","check_number":"100","payment_date":"2024-01-05","bill_date":"2024-01-02","paid":"50.00","payee_name":"Example Co"},
    {"payable_invoice_detail_id":"2","property_id":"1","work_order_id":"2","account_name":"Repairs Labor","bill_date":"2024-01-02","paid":"20.00","payee_name":"Example Co"},
    {"payable_invoice_detail_id":"3","property_id":"1","account_name":"Repairs Labor","bill_date":"2024-01-02","paid":"2000.00","payee_name":"Example Co"}]'),
  ('guest_cards', '', '[{"guest_card_id":"1","property_id":"1","received":"2024-01-01"}]'),
  ('rental_applications', '', '[{"rental_application_id":"1","property_id":"1","unit_id":"1","received":"2024-05-01","status":"Decision Pending"}]'),
  ('showings', '', '[{"showing_id":"1","created_at":"2024-01-01T12:00:00Z","property_id":"1","unit_id":"1","showing_time":"2024-01-02T17:00:00Z","status":"Completed"}]'),
  ('loans', '', '[{"loan_id":"1","property_id":"1"}]'),
  ('aged_receivables_detail', '2024-01-31', '[{"property_id":"1","unit_id":"1","amount_receivable":"10.00"}]'),
  ('annual_budget_comparative', '2024-01', '[{"account_name":"Total Operating Income","mtd_actual":"900.00"}]'),
  ('rentable_items', '', '[{"property_id":"1","rentable_item_name":"Spot 1"}]'),
  ('delinquency', '2024-01-31', '[{"property_id":"1","unit_id":"1","occupancy_id":"1","amount_receivable":"10.00"}]');

select pg_temp.import(o, f.report, f.scope, f.rows) from unnest(array[:'a', :'b']::uuid[]) o cross join fixtures f;
insert into app.account_mapping (org_id, account_number, role, expense_group)
select o, m.number, m.role, m.expense_group from unnest(array[:'a', :'b']::uuid[]) o
cross join (values ('1150', 'operating_cash', null), ('4100', 'rent_income', null), ('6072', null, 'repairs_and_maintenance')) m(number, role, expense_group);
insert into app.job_names (org_id, job_key, name) select o, 'wo:1', 'Fixed it' from unnest(array[:'a', :'b']::uuid[]) o;
select silver.refresh_all(:'a');
select silver.refresh_all(:'b');

create temporary table results (name text, rows bigint, different bigint) on commit drop;
select set_config('test.org', :'a', true) \g /dev/null

do $$
declare
  v record;
  org uuid := current_setting('test.org')::uuid;
  seen bigint;
  diff bigint;
begin
  for v in
    select c.oid::regclass::text as name
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('bronze', 'silver', 'gold') and c.relkind in ('v', 'r') and c.relname <> 'derived_tables'
  loop
    perform set_config('app.org_id', org::text, true);
    set local role ream_app;
    execute format('create temporary table seen on commit drop as select * from %s', v.name);
    reset role;
    perform set_config('app.org_id', '', true);
    execute 'select count(*) from pg_temp.seen' into seen;
    execute format($q$
      select count(*) from (
        (select * from %1$s where org_id = %2$L except all select * from pg_temp.seen)
        union all
        (select * from pg_temp.seen except all select * from %1$s where org_id = %2$L)
      ) x$q$, v.name, org) into diff;
    insert into pg_temp.results values (v.name, seen, diff);
    drop table pg_temp.seen;
  end loop;
end $$;

select is_empty('select * from app.tenancy_violations()', 'every view is security_invoker and carries org_id');
select is_empty('select name from results where rows = 0', 'every view has rows to compare');
select is_empty('select name, different from results where different <> 0', 'no view combines the two organizations');

select * from finish(true);
rollback;
