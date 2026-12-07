-- The app signs in as a restricted role instead of signing in as the owner and switching role per transaction, which
-- any SQL on the connection could switch back.
--
--   ream_app   the app's reads and saves. No bypass, member of no other role: one organization at a time (app.org_id).
--   ream_auth  working out who is asking. It can run the two lookups below and nothing else.
--
-- The lookups move off ream_app because they list organization ids, and knowing another organization's id is what it
-- would take to point app.org_id at it. Ids are random, so without the list they cannot practically be guessed.
--
-- Passwords are not in the repository: scripts/db-logins.ts sets them. A login role without one cannot sign in.

do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'ream_auth') then create role ream_auth nologin; end if;
end $$;
alter role ream_app login;
alter role ream_auth login;

grant usage on schema app to ream_auth;
grant execute on function app.memberships_for(text), app.list_orgs() to ream_auth;
revoke execute on function app.memberships_for(text), app.list_orgs() from ream_app;
