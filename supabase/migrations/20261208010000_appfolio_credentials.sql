-- AppFolio Reports API credentials, one set per organization.
--
-- The client id and secret are one JSON secret in Supabase Vault (encrypted at rest). The app can save its own
-- organization's credentials and see that they are there; it has no way to read them back. Only the database owner,
-- which the import scripts sign in as, can decrypt them.
--
-- The subdomain becomes the host the credentials are sent to (https://<subdomain>.appfolio.com), so it must be a single
-- DNS label: anything with a dot, slash, @ or : could point somewhere else.

set local search_path = '';

create table app.appfolio_credentials (
  org_id    uuid primary key default app.current_org_id() references app.orgs (id) on delete cascade,
  subdomain text not null check (subdomain collate "C" ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'),
  secret_id uuid not null unique, -- vault.secrets.id
  saved_at  timestamptz not null default now()
);
comment on table app.appfolio_credentials is 'Which AppFolio account an organization imports from. The client id and secret are in Supabase Vault.';

-- No grants: the app goes through the two functions below.
alter table app.appfolio_credentials enable row level security;
create policy org_isolation on app.appfolio_credentials
  using (org_id = (select app.current_org_id())) with check (org_id = (select app.current_org_id()));
revoke all on app.appfolio_credentials from public, anon, authenticated;

-- Security definer: the app has no access to Vault. It runs as the owner, which row-level security does not limit, so it
-- names app.current_org_id() itself. Errors never quote an argument.
create function app.set_appfolio_credentials(p_subdomain text, p_client_id text, p_client_secret text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  secret uuid;
begin
  if app.current_org_id() is null then raise exception 'app.org_id is not set'; end if;
  -- Two saves at once must not both create a secret.
  perform 1 from app.orgs where id = app.current_org_id() for update;
  if not found then raise exception 'unknown organization'; end if;
  if p_subdomain is null or p_subdomain collate "C" !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' then
    raise exception 'invalid AppFolio subdomain' using errcode = '22023';
  end if;
  if coalesce(p_client_id, '') = '' or coalesce(p_client_secret, '') = '' then
    raise exception 'client id and client secret are required' using errcode = '22023';
  end if;

  select c.secret_id into secret from app.appfolio_credentials c where c.org_id = app.current_org_id();
  if secret is null then
    -- vault.create_secret writes what it is given and encrypts it in a second statement, which leaves the plaintext in
    -- the old row version and the write-ahead log. So create a placeholder; vault.update_secret encrypts before writing.
    secret := vault.create_secret('placeholder', 'appfolio:' || app.current_org_id()::text, 'AppFolio Reports API client');
  end if;
  perform vault.update_secret(secret, jsonb_build_object('client_id', p_client_id, 'client_secret', p_client_secret)::text);

  insert into app.appfolio_credentials (org_id, subdomain, secret_id)
  values (app.current_org_id(), p_subdomain, secret)
  on conflict (org_id) do update set subdomain = excluded.subdomain, saved_at = now();
end $$;

-- Whether credentials are saved: a row means yes. Never the client id or secret.
create function app.appfolio_credentials_status() returns table (subdomain text, saved_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.subdomain, c.saved_at from app.appfolio_credentials c where c.org_id = app.current_org_id()
$$;

-- Removing the row (or its organization) removes the secret too.
create function app.forget_appfolio_secret() returns trigger language plpgsql set search_path = '' as $$
begin
  delete from vault.secrets where id = old.secret_id;
  return old;
end $$;
create trigger forget_secret after delete on app.appfolio_credentials
  for each row execute function app.forget_appfolio_secret();

revoke execute on function app.set_appfolio_credentials(text, text, text), app.appfolio_credentials_status(),
  app.forget_appfolio_secret() from public, anon, authenticated;
grant execute on function app.set_appfolio_credentials(text, text, text), app.appfolio_credentials_status() to ream_app;
