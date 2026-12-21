-- gold.lease_renewals takes the old rent from the tenant's own ledger and leaves it out when it cannot be known;
-- gold.relet_uplift compares a new tenancy with the last rent in the unit; both stay inside one organization.
begin;
create extension if not exists pgtap;
grant usage on schema extensions to ream_app; -- where `supabase test db` puts pgtap; rolled back
select plan(10);

select app.create_org('test-renew', 'Test Renew') as a, app.create_org('test-other', 'Test Other') as b \gset

create function pg_temp.import(p_org uuid, p_report text, p_scope text, p_rows jsonb) returns void language plpgsql as $$
declare
  run bigint;
begin
  insert into bronze.sync_runs (org_id, report, scope, params, status) values (p_org, p_report, p_scope, '{}', 'ok') returning id into run;
  insert into bronze.appfolio_report_rows (org_id, report, scope, row_hash, payload, first_seen_run_id, last_seen_run_id)
  select p_org, p_report, p_scope, md5(r::text), r, run, run from jsonb_array_elements(p_rows) r;
end $$;

insert into app.account_mapping (org_id, account_number, role) values (:'a', '4100', 'rent_income');
select pg_temp.import(:'a', 'unit_directory', '', '[
  {"unit_id":"1","property_id":"1","property_name":"1 Example St","unit_name":"unit-101","unit_address":"1 Example St 101"},
  {"unit_id":"2","property_id":"1","property_name":"1 Example St","unit_name":"unit-102","unit_address":"1 Example St 102"},
  {"unit_id":"3","property_id":"1","property_name":"1 Example St","unit_name":"unit-103","unit_address":"1 Example St 103"},
  {"unit_id":"4","property_id":"1","property_name":"1 Example St","unit_name":"unit-104","unit_address":"1 Example St 104"}]');
-- Occupancy 1 renewed on 2024-02-01 (old rent from the ledger); 2 moved in during the month before its increase (a part-month
-- charge, so no old rent); 3 has a renewal signed for a date still ahead; 4 is a re-let: occupancy 5 left, 6 moved in.
select pg_temp.import(:'a', 'tenant_directory', '', '[
  {"tenant_id":"1","occupancy_id":"1","unit_id":"1","property_id":"1","move_in":"2022-02-01","rent":"950.00","last_lease_renewal":"2024-02-01","last_rent_increase":"2024-02-01"},
  {"tenant_id":"2","occupancy_id":"1","unit_id":"1","property_id":"1","move_in":"2022-02-01","rent":"950.00","last_lease_renewal":"2024-02-01","last_rent_increase":"2024-02-01"},
  {"occupancy_id":"2","unit_id":"2","property_id":"1","move_in":"2024-01-15","rent":"800.00","last_lease_renewal":"2024-02-01","last_rent_increase":"2024-02-01"},
  {"occupancy_id":"3","unit_id":"3","property_id":"1","move_in":"2023-01-01","rent":"700.00","last_lease_renewal":"2999-01-01","last_rent_increase":"2023-01-01"},
  {"occupancy_id":"5","unit_id":"4","property_id":"1","move_in":"2022-01-01","move_out":"2024-03-31","rent":"0.00"},
  {"occupancy_id":"6","unit_id":"4","property_id":"1","move_in":"2024-04-10","rent":"1000.00"}]');
select pg_temp.import(:'a', 'resident_financial_activity', '2024-01', '[
  {"unit_name":"unit-101","unit_address":"1 Example St 101","occupancy_name":"Ada Example","account":"4100 - Rent","sum_charges":"900.00"},
  {"unit_name":"unit-102","unit_address":"1 Example St 102","occupancy_name":"Bob Example","account":"4100 - Rent","sum_charges":"400.00"},
  {"unit_name":"unit-104","unit_address":"1 Example St 104","occupancy_name":"Cy Example","account":"4100 - Rent","sum_charges":"850.00"}]');
select pg_temp.import(:'a', 'resident_financial_activity', '2024-02', '[
  {"unit_name":"unit-101","unit_address":"1 Example St 101","occupancy_name":"Ada Example","account":"4100 - Rent","sum_charges":"950.00"},
  {"unit_name":"unit-101","unit_address":"1 Example St 101","occupancy_name":"Ada Example","account":"2300 - Prepaid Rent","sum_charges":"0.00"},
  {"unit_name":"unit-102","unit_address":"1 Example St 102","occupancy_name":"Bob Example","account":"4100 - Rent","sum_charges":"800.00"},
  {"unit_name":"unit-104","unit_address":"1 Example St 104","occupancy_name":"Cy Example","account":"4100 - Rent","sum_charges":"900.00"}]');
select pg_temp.import(:'a', 'resident_financial_activity', '2024-03', '[
  {"unit_name":"unit-104","unit_address":"1 Example St 104","occupancy_name":"Cy Example","account":"4100 - Rent","sum_charges":"450.00"}]');
select pg_temp.import(:'a', 'lease_expiration_detail', '', '[
  {"tenant_id":"1","occupancy_id":"1","unit_id":"1","property_id":"1","lease_expires":"2999-03-31","rent":"950.00","market_rent":"1000.00","status":"Eligible"},
  {"tenant_id":"2","occupancy_id":"1","unit_id":"1","property_id":"1","lease_expires":"2999-03-31","rent":"950.00","market_rent":"1000.00","status":"Eligible"},
  {"occupancy_id":"2","unit_id":"2","property_id":"1","rent":"800.00","market_rent":"900.00","status":"Not Eligible"}]');
select silver.refresh_all(:'a');

set local role ream_app;
select set_config('app.org_id', :'a', true);

select results_eq(
  $$select occupancy_id::int, rent_before, rent_after, uplift, uplift_pct, annual_value_added from gold.lease_renewals where occupancy_id = 1$$,
  $$values (1, 900.00, 950.00, 50.00, 5.6, 600.00)$$, 'a renewal: old rent from the tenant ledger the month before, new rent from the rent roll, uplift x 12');
select is((select count(*)::int from gold.lease_renewals where occupancy_id = 1), 1, 'co-tenant rows make one renewal');
select results_eq(
  $$select rent_before, uplift, annual_value_added from gold.lease_renewals where occupancy_id = 2$$,
  $$values (null::numeric, null::numeric, null::numeric)$$, 'a tenant who moved in the month before has only a part-month charge: old rent unknown, no uplift');
select results_eq(
  $$select starts_later, rent_before, rent_after, uplift from gold.lease_renewals where occupancy_id = 3$$,
  $$values (true, 700.00, null::numeric, null::numeric)$$, 'a signed renewal still ahead shows today''s rent and no uplift');
select results_eq(
  $$select previous_rent, new_rent, uplift, annual_value_added from gold.relet_uplift where occupancy_id = 6$$,
  $$values (900.00, 1000.00, 100.00, 1200.00)$$, 're-let: the largest rent in the last three months (not the part month) against the new rent');
select is((select count(*)::int from gold.relet_uplift where occupancy_id = 5), 0, 'the first tenancy of a unit is not a re-let');
select is((select count(*)::int from silver.lease_expirations), 2, 'one row per lease in the expiration report');
select results_eq(
  $$select lease_expires is null, renewal_status from silver.lease_expirations where occupancy_id = 2$$,
  $$values (true, 'Not Eligible')$$, 'a month-to-month lease has no end date');

select set_config('app.org_id', :'b', true);
select is((select count(*)::int from gold.lease_renewals) + (select count(*)::int from gold.relet_uplift) + (select count(*)::int from silver.lease_expirations)
  + (select count(*)::int from silver.unit_rent_monthly), 0, 'another organization sees none of it');
reset role;
select is((select count(*)::int from gold.lease_renewals where org_id = :'a'), 3, 'three occupancies have a renewal on record');

select * from finish();
rollback;
