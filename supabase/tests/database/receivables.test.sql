-- silver.receivables and silver.delinquency: each property group's own newest successful snapshot.
-- Made-up ids and round amounts.
begin;
create extension if not exists pgtap;
grant usage on schema extensions to ream_app;
select plan(13);

select app.create_org('test-a', 'Test A') as a, app.create_org('test-b', 'Test B') as b \gset

-- One as-of call (aged receivables unless named): p_owed maps property id to amount, p_asked is the group's property list.
create function pg_temp.snapshot(p_org uuid, p_group int, p_day text, p_asked bigint[], p_owed jsonb, p_status text default 'ok', p_report text default 'aged_receivables_detail')
returns void language plpgsql as $$
declare
  run bigint;
begin
  insert into bronze.sync_runs (org_id, report, scope, params, status, property_ids)
  values (p_org, p_report, p_day,
          jsonb_build_object('properties', jsonb_build_object('property_groups_ids', jsonb_build_array(p_group))), p_status, p_asked)
  returning id into run;
  insert into bronze.appfolio_report_rows (org_id, report, scope, row_hash, payload, first_seen_run_id, last_seen_run_id)
  select p_org, p_report, p_day, md5(e.key || e.value),
         jsonb_build_object('property_id', e.key, 'amount_receivable', e.value), run, run
  from jsonb_each_text(p_owed) e
  on conflict (org_id, report, scope, row_hash) do update set last_seen_run_id = excluded.last_seen_run_id;
end $$;

create function pg_temp.owed(p_org uuid) returns text language sql as $$
  select coalesce(string_agg(property_id || '=' || amount_receivable, ' ' order by property_id, amount_receivable), 'nothing')
  from silver.receivables where org_id = p_org
$$;

-- Group 11 holds properties 1 and 3, group 22 holds 2 and 3 (property 3 is in both).
select pg_temp.snapshot(:'a', 11, '2024-01-01', '{1,3}', '{"1":"100","3":"300"}');
select pg_temp.snapshot(:'a', 22, '2024-01-01', '{2,3}', '{"2":"200","3":"300"}');
select is(pg_temp.owed(:'a'), '1=100 2=200 3=300', 'two groups, one day: a property in both counts once');

-- Organization B reuses the same group and property ids.
select pg_temp.snapshot(:'b', 11, '2024-03-01', '{1,3}', '{"1":"900"}');
select is(pg_temp.owed(:'a'), '1=100 2=200 3=300', 'another organization''s newer snapshot changes nothing');

-- The next night group 22's call fails (after the run was recorded).
select pg_temp.snapshot(:'a', 11, '2024-01-02', '{1,3}', '{"1":"110","3":"310"}');
select pg_temp.snapshot(:'a', 22, '2024-01-02', '{2,3}', '{}', 'failed');
select is(pg_temp.owed(:'a'), '1=110 2=200 3=310',
  'a group whose call failed keeps its last balances; the shared property takes the newer one, once');

-- Both groups report the shared property on one day with different amounts: the later call wins.
select pg_temp.snapshot(:'a', 22, '2024-01-02', '{2,3}', '{"2":"220","3":"320"}');
select is(pg_temp.owed(:'a'), '1=110 2=220 3=320', 'differing rows for a shared property are not added up');

-- A run that crosses midnight.
select pg_temp.snapshot(:'a', 11, '2024-01-03', '{1,3}', '{"1":"130","3":"330"}');
select is(pg_temp.owed(:'a'), '1=130 2=220 3=330', 'groups imported on different days are both shown');

-- Group 11 succeeds and property 3 has paid; group 22 fails, still holding an older balance for it.
select pg_temp.snapshot(:'a', 11, '2024-01-04', '{1,3}', '{"1":"130"}');
select pg_temp.snapshot(:'a', 22, '2024-01-04', '{2,3}', '{}', 'failed');
select is(pg_temp.owed(:'a'), '1=130 2=220', 'paid in full stays paid, even where another group last saw a balance');

-- Everyone in group 11 has paid: a successful snapshot with no rows at all.
select pg_temp.snapshot(:'a', 11, '2024-01-05', '{1,3}', '{}');
select is(pg_temp.owed(:'a'), '2=220', 'an empty snapshot replaces the older one instead of bringing it back');

select pg_temp.snapshot(:'a', 22, '2024-01-05', '{2,3}', '{}');
select is(pg_temp.owed(:'a'), 'nothing', 'nobody owes anything');

-- Runs from before property_ids was recorded: each group still shows its own newest day.
select app.create_org('test-c', 'Test C') as c \gset
select pg_temp.snapshot(:'c', 11, '2024-01-01', null, '{"1":"100"}');
select pg_temp.snapshot(:'c', 22, '2024-01-02', null, '{"2":"200"}');
select is(pg_temp.owed(:'c'), '1=100 2=200', 'without a recorded property list, groups on different days are both shown');

-- The delinquency report goes through the same rule, apart from receivables.
create function pg_temp.late(p_org uuid) returns text language sql as $$
  select coalesce(string_agg(property_id || '=' || amount_receivable, ' ' order by property_id, amount_receivable), 'nothing')
  from silver.delinquency where org_id = p_org
$$;
select pg_temp.snapshot(:'a', 11, '2024-01-01', '{1,3}', '{"1":"10","3":"30"}', 'ok', 'delinquency');
select pg_temp.snapshot(:'a', 22, '2024-01-01', '{2,3}', '{"2":"20","3":"31"}', 'ok', 'delinquency');
select is(pg_temp.late(:'a'), '1=10 2=20 3=31', 'delinquency: a property in two groups counts once');
select pg_temp.snapshot(:'a', 11, '2024-01-02', '{1,3}', '{"1":"10"}', 'ok', 'delinquency');
select is(pg_temp.late(:'a'), '1=10 2=20', 'delinquency: paid in full is not brought back by the other group');

-- As the app sees it.
set role ream_app;
select set_config('app.org_id', :'b', true) \g /dev/null
select results_eq('select property_id, amount_receivable from silver.receivables', $$ values (1::bigint, 900::numeric) $$, 'ream_app sees only its organization');
select set_config('app.org_id', '', true) \g /dev/null
select is_empty('select * from silver.receivables', 'and nothing with no organization set');
reset role;

select * from finish(true);
rollback;
