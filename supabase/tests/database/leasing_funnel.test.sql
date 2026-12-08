-- gold.leasing_funnel counts each unit's activity since its last tenant moved in, and only for its own organization.
begin;
create extension if not exists pgtap;
grant usage on schema extensions to ream_app; -- where `supabase test db` puts pgtap; rolled back
select plan(7);

select app.create_org('test-funnel', 'Test Funnel') as a, app.create_org('test-other', 'Test Other') as b \gset

create function pg_temp.import(p_org uuid, p_report text, p_rows jsonb) returns void language plpgsql as $$
declare
  run bigint;
begin
  insert into bronze.sync_runs (org_id, report, scope, params, status) values (p_org, p_report, '', '{}', 'ok') returning id into run;
  insert into bronze.appfolio_report_rows (org_id, report, scope, row_hash, payload, first_seen_run_id, last_seen_run_id)
  select p_org, p_report, '', md5(r::text), r, run, run from jsonb_array_elements(p_rows) r;
end $$;

select pg_temp.import(:'a', 'unit_directory', '[
  {"unit_id":"1","property_id":"1","unit_name":"unit-101","posted_to_website":"Yes","posted_to_internet":"No"},
  {"unit_id":"2","property_id":"1","unit_name":"unit-102"}]');
select pg_temp.import(:'a', 'rent_roll', '[{"unit_id":"1","status":"Vacant-Unrented"},{"unit_id":"2","status":"Current"}]');
select pg_temp.import(:'a', 'tenant_directory', '[{"occupancy_id":"1","unit_id":"1","property_id":"1","move_in":"2022-01-01","move_out":"2023-12-31"}]');
-- The same card twice, and one from before the last tenancy.
select pg_temp.import(:'a', 'guest_cards', '[
  {"guest_card_id":"1","property_id":"1","unit_id":"1","received":"2024-01-01"},
  {"guest_card_id":"1","property_id":"1","unit_id":"1","received":"2024-01-03"},
  {"guest_card_id":"2","property_id":"1","unit_id":"1","received":"2021-06-01"}]');
select pg_temp.import(:'a', 'showings', '[
  {"showing_id":"1","created_at":"2024-01-02T12:00:00Z","property_id":"1","unit_id":"1","showing_time":"2024-01-05T17:00:00Z","status":"Canceled"},
  {"showing_id":"2","created_at":"2024-01-06T12:00:00Z","property_id":"1","unit_id":"1","showing_time":"2024-01-09T17:00:00Z","status":"Completed"},
  {"showing_id":"3","created_at":"2021-06-01T12:00:00Z","property_id":"1","unit_id":"1","showing_time":"2021-06-02T17:00:00Z","status":"Completed"},
  {"showing_id":"4","created_at":"2024-01-02T12:00:00Z","property_id":"1","unit_id":"1","showing_time":"2999-01-01T17:00:00Z","status":"Scheduled"},
  {"showing_id":"5","created_at":"2021-12-30T12:00:00Z","property_id":"1","unit_id":"1","showing_time":"2022-01-03T17:00:00Z","status":"Completed"}]');
select pg_temp.import(:'a', 'rental_applications', '[
  {"rental_application_id":"1","property_id":"1","unit_id":"1","received":"2024-01-10","status":"Denied","screened_on":"2024-01-11"},
  {"rental_application_id":"2","property_id":"1","unit_id":"1","received":"2024-01-12","status":"Decision Pending"}]');
select silver.refresh_all(:'a');

set local role ream_app;
select set_config('app.org_id', :'a', true);

select is((select count(*)::int from gold.leasing_funnel), 1, 'only the vacant unit is in the funnel');
select is((select leads from gold.leasing_funnel), 1, 'a repeated card counts once, and an older one not at all');
select results_eq(
  $$select showings, showings_completed, showings_canceled from gold.leasing_funnel$$,
  $$values (2, 1, 1)$$, 'showings booked since the last move-in, by AppFolio status');
select is((select (last_showing_at at time zone 'UTC')::date from gold.leasing_funnel), date '2024-01-09', 'most recent showing is a past one');
select ok((select next_showing_at > now() from gold.leasing_funnel), 'a booked showing ahead is the next one');
select results_eq(
  $$select applications, applications_open, applications_screened, applications_approved, posted_to_website from gold.leasing_funnel$$,
  $$values (2, 1, 1, 0, true)$$, 'applications by how far they got, and the listing flag');

select set_config('app.org_id', :'b', true);
select is((select count(*)::int from gold.leasing_funnel) + (select count(*)::int from silver.showings), 0, 'another organization sees none of it');

select * from finish();
rollback;
