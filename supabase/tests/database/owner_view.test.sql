-- Owner view: the newest delinquency snapshot per property group, and notes kept to their organization. Made-up rows.
begin;
create extension if not exists pgtap;
grant usage on schema extensions to ream_app;
select plan(9);

select app.create_org('own-a', 'Own A') as a, app.create_org('own-b', 'Own B') as b \gset

create function pg_temp.snapshot(p_org uuid, p_group int, p_day text, p_rows jsonb) returns void language plpgsql as $$
declare
  run bigint;
begin
  insert into bronze.sync_runs (org_id, report, scope, params, status)
  values (p_org, 'delinquency', p_day, jsonb_build_object('properties', jsonb_build_object('property_groups_ids', jsonb_build_array(p_group))), 'ok')
  returning id into run;
  insert into bronze.appfolio_report_rows (org_id, report, scope, row_hash, payload, first_seen_run_id, last_seen_run_id)
  select p_org, 'delinquency', p_day, md5(r::text), r, run, run from jsonb_array_elements(p_rows) r;
end $$;

-- Group 1 was imported twice; group 2 once, earlier; group 3 owed money once and nothing the next day.
select pg_temp.snapshot(:'a', 1, '2000-01-01', '[{"occupancy_id":"1","name":"Ada Example","amount_receivable":"900.00"}]');
select pg_temp.snapshot(:'a', 1, '2000-02-01', '[{"occupancy_id":"1","name":"Ada Example","amount_receivable":"100.50","00_to30":"100.50","last_payment":"2000-01-20"}]');
select pg_temp.snapshot(:'a', 2, '2000-01-01', '[{"occupancy_id":"2","name":"Bo Example","amount_receivable":"50.00"}]');
select pg_temp.snapshot(:'a', 3, '2000-01-01', '[{"occupancy_id":"3","name":"Cy Example","amount_receivable":"75.00"}]');
select pg_temp.snapshot(:'a', 3, '2000-02-01', '[]');

create function pg_temp.import(p_org uuid, p_report text, p_rows jsonb) returns void language plpgsql as $$
declare
  run bigint;
begin
  insert into bronze.sync_runs (org_id, report, params, status) values (p_org, p_report, '{}', 'ok') returning id into run;
  insert into bronze.appfolio_report_rows (org_id, report, row_hash, payload, first_seen_run_id, last_seen_run_id)
  select p_org, p_report, md5(r::text), r, run, run from jsonb_array_elements(p_rows) r;
end $$;
select pg_temp.import(:'a', 'unit_directory', '[{"unit_id":"1","property_id":"1","unit_name":"unit-101"},{"unit_id":"2","property_id":"1","unit_name":"unit-102"}]');
select pg_temp.import(:'a', 'rent_roll', '[{"unit_id":"1","status":"Evict"},{"unit_id":"2","status":"Current"}]');
select pg_temp.import(:'a', 'work_order', '[{"work_order_id":"1","property_id":"1","job_description":"Replace valve"},{"work_order_id":"2","property_id":"1","job_description":"","service_request_description":"Sink leaks"}]');

set role ream_app;
select set_config('app.org_id', :'a', true) \g /dev/null

select results_eq('select unit_name from gold.leasing_funnel', array['unit-101'], 'a unit being evicted is one to fill');
select results_eq('select description from silver.work_orders order by work_order_id', array['Replace valve', 'Sink leaks'], 'a work order says what the work is');

select results_eq('select occupancy_id, amount_receivable, as_of::text from silver.delinquency order by 1',
  $$ values (1::bigint, 100.50::numeric, '2000-02-01'), (2::bigint, 50.00::numeric, '2000-01-01') $$,
  'each group shows its newest day, and a group that owes nothing shows nobody');

select lives_ok($$ insert into app.owner_notes (section, group_id, body) values ('updates', 1, 'Roof inspection booked') $$, 'a group note');
select lives_ok($$ insert into app.owner_notes (section, property_id, unit_id, body) values ('leasing', 1, 1, 'Showing Friday') $$, 'a unit note');
select throws_ok($$ insert into app.owner_notes (section, body) values ('updates', 'about nothing') $$, '23514', null, 'a note is about a group or a building');
select throws_ok(format('insert into app.owner_notes (org_id, section, group_id, body) values (%L, %L, 1, %L)', :'b', 'updates', 'x'),
  '42501', null, 'A cannot write a note into B');
select throws_ok('delete from app.owner_notes', '42501', null, 'notes are marked done, not deleted');

select set_config('app.org_id', :'b', true) \g /dev/null
select is((select count(*)::int from app.owner_notes) + (select count(*)::int from silver.delinquency), 0, 'B sees none of A');

select * from finish(true);
rollback;
