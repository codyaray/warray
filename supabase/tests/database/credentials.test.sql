-- AppFolio credentials: one set per organization, writable by the app, readable only by the owner. Made-up values.
begin;
create extension if not exists pgtap;
grant usage on schema extensions to ream_app, ream_auth, ream_worker;
grant ream_auth to current_user; -- so the test can act as it
select plan(57);

select app.create_org('creds-a', 'Creds A') as a, app.create_org('creds-b', 'Creds B') as b \gset

set role ream_app;
select set_config('app.org_id', '', true) \g /dev/null
select throws_ok($$ select app.set_appfolio_credentials('acme', 'fake-id', 'fake-secret') $$,
  'P0001', 'app.org_id is not set', 'no organization set: nothing can be saved');
select is_empty('select * from app.appfolio_credentials_status()', 'no organization set: no status');

select set_config('app.org_id', :'a', true) \g /dev/null
select lives_ok($$ select app.set_appfolio_credentials('example-a', 'fake-id-a', 'fake-secret-a') $$, 'A saves its credentials');
select results_eq('select subdomain from app.appfolio_credentials_status()', array['example-a'], 'A sees that they are saved');

select set_config('app.org_id', :'b', true) \g /dev/null
select is_empty('select * from app.appfolio_credentials_status()', 'B does not see A''s');
select app.set_appfolio_credentials('example-b', 'fake-id-b', 'fake-secret-b');
select results_eq('select subdomain from app.appfolio_credentials_status()', array['example-b'], 'B sees only its own');

select set_config('app.org_id', :'a', true) \g /dev/null
select app.set_appfolio_credentials('example-a2', 'fake-id-a2', 'fake-secret-a2');
select results_eq('select subdomain from app.appfolio_credentials_status()', array['example-a2'], 'A replaces its credentials');

-- The subdomain is the host the credentials are sent to.
select throws_ok(format('select app.set_appfolio_credentials(%L, %L, %L)', bad, 'fake-id', 'fake-secret'),
  '22023', 'invalid AppFolio subdomain', 'rejected subdomain: ' || coalesce(replace(bad, E'\n', '<newline>'), 'null'))
from unnest(array[
  null, '', 'evil.example', 'evil.example/', 'a/b', 'a@evil', 'a:443', 'a#', 'a?', E'a\\b', 'a%2e', ' acme', 'acme ',
  E'acme\n', E'acme\nevil.example', 'Acme', '-acme', 'acme-', 'a_b', 'acmé', repeat('a', 64)
]) as bad;
select throws_ok($$ select app.set_appfolio_credentials('acme', '', 'fake-secret') $$,
  '22023', 'client id and client secret are required', 'a client id is required');
select throws_ok($$ select app.set_appfolio_credentials('acme', 'fake-id', null) $$,
  '22023', 'client id and client secret are required', 'a client secret is required');
select results_eq('select subdomain from app.appfolio_credentials_status()', array['example-a2'], 'a refused save changes nothing');

-- No way to read them back.
select throws_ok('select * from app.appfolio_credentials', '42501', null, 'the app cannot read the table');
select throws_ok('select subdomain from app.appfolio_credentials', '42501', null, 'not even one column');
select throws_ok($$ update app.appfolio_credentials set subdomain = 'evil' $$, '42501', null, 'nor change it directly');
select throws_ok('delete from app.appfolio_credentials', '42501', null, 'nor delete it');
select throws_ok('select * from vault.decrypted_secrets', '42501', null, 'the app cannot read decrypted secrets');
select throws_ok('select * from vault.secrets', '42501', null, 'nor the encrypted ones');
select throws_ok($$ select vault.create_secret('x') $$, '42501', null, 'nor use Vault functions');
select throws_ok($$ select vault.update_secret(gen_random_uuid(), 'x') $$, '42501', null, 'nor overwrite a secret');
reset role;

select is_empty(
  $$ select 1 from pg_auth_members where member = 'ream_app'::regrole $$,
  'ream_app belongs to no other role it could switch to');
-- Anything the app can call that touches Vault would be a way in: only the save, which returns nothing.
select results_eq(
  $$ select p.proname::text collate "default", p.prorettype::regtype::text collate "default"
     from pg_proc p
     where p.pronamespace <> 'vault'::regnamespace and p.prosrc ilike '%vault.%'
       and has_function_privilege('ream_app', p.oid, 'execute') and has_schema_privilege('ream_app', p.pronamespace, 'usage') $$,
  $$ values ('set_appfolio_credentials', 'void') $$,
  'the only function the app can run that touches Vault returns nothing');
select is(
  (select pg_get_function_result('app.appfolio_credentials_status()'::regprocedure)),
  'TABLE(subdomain text, saved_at timestamp with time zone)', 'the status holds no secret columns');

set role ream_auth;
select set_config('app.org_id', :'a', true) \g /dev/null
select throws_ok('select * from app.appfolio_credentials', '42501', null, 'ream_auth cannot read the table');
select throws_ok('select * from vault.decrypted_secrets', '42501', null, 'ream_auth cannot read Vault');
select throws_ok('select * from app.appfolio_credentials_status()', '42501', null, 'ream_auth cannot see the status');
select throws_ok($$ select app.set_appfolio_credentials('acme', 'x', 'y') $$, '42501', null, 'ream_auth cannot save');
set role ream_worker;
select throws_ok('select * from app.appfolio_credentials', '42501', null, 'ream_worker cannot read the table');
select throws_ok('select * from vault.decrypted_secrets', '42501', null, 'ream_worker cannot read Vault');
select throws_ok('select * from app.appfolio_credentials_status()', '42501', null, 'ream_worker cannot see the status');
select throws_ok($$ select app.set_appfolio_credentials('acme', 'x', 'y') $$, '42501', null, 'ream_worker cannot save');
reset role;

select is_empty(
  $$ select r, f from unnest(array['anon', 'authenticated']) r,
       unnest(array['app.set_appfolio_credentials(text, text, text)', 'app.appfolio_credentials_status()']) f
     where has_function_privilege(r, f, 'execute') or has_table_privilege(r, 'app.appfolio_credentials', 'select') $$,
  'the Data API roles hold nothing');

-- The owner, as the import scripts sign in.
select results_eq(
  format($$ select c.subdomain, s.decrypted_secret::jsonb from app.appfolio_credentials c
            join vault.decrypted_secrets s on s.id = c.secret_id where c.org_id in (%L, %L) order by 1 $$, :'a', :'b'),
  $$ values ('example-a2'::text, '{"client_id":"fake-id-a2","client_secret":"fake-secret-a2"}'::jsonb),
            ('example-b', '{"client_id":"fake-id-b","client_secret":"fake-secret-b"}') $$,
  'the owner reads each organization''s own credentials');
select is_empty(
  $$ select 1 from vault.secrets where secret like '%fake-secret%' or secret like '%fake-id%' $$,
  'stored encrypted');
select is((select count(*)::int from vault.secrets where name = 'appfolio:' || :'a'), 1, 'replacing keeps one secret');
select throws_ok(
  format($$ update app.appfolio_credentials set subdomain = 'evil.example' where org_id = %L $$, :'a'),
  '23514', null, 'the table itself refuses a bad subdomain, from the owner too');

delete from app.orgs where id = :'a';
select is((select count(*)::int from vault.secrets where name = 'appfolio:' || :'a'), 0, 'deleting an organization deletes its secret');
select is((select count(*)::int from vault.secrets where name = 'appfolio:' || :'b'), 1, 'and nobody else''s');

select * from finish();
rollback;
