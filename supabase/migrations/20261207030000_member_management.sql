-- What an admin may change from the Settings page: the organization's name and who holds which role in it.
-- app.users is shared by every organization and the app cannot read it, so members go through these functions. They run
-- as the owner, which row-level security does not limit: each one names app.current_org_id() itself.

grant update (name) on app.orgs to ream_app;
create policy org_rename on app.orgs for update using (id = (select app.current_org_id())) with check (id = (select app.current_org_id()));

create function app.org_members() returns table (email text, role text)
language sql stable security definer set search_path = '' as $$
  select u.email, m.role
  from app.memberships m
  join app.users u on u.id = m.user_id
  where m.org_id = app.current_org_id()
  order by u.email, m.role
$$;

create function app.add_member(p_email text, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  member uuid;
begin
  if app.current_org_id() is null then raise exception 'app.org_id is not set'; end if;
  insert into app.users (email) values (lower(trim(p_email)))
  on conflict (email) do update set email = excluded.email
  returning id into member;
  insert into app.memberships (org_id, user_id, role) values (app.current_org_id(), member, p_role)
  on conflict do nothing;
end $$;

-- False when refused: an organization that has an admin keeps at least one, or nobody could manage it.
create function app.remove_member(p_email text, p_role text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if app.current_org_id() is null then raise exception 'app.org_id is not set'; end if;
  -- Two removals at once must not each think the other admin is staying.
  perform 1 from app.orgs where id = app.current_org_id() for update;
  if p_role = 'admin' and not exists (
    select 1 from app.memberships m join app.users u on u.id = m.user_id
    where m.org_id = app.current_org_id() and m.role = 'admin' and u.email <> lower(trim(p_email))
  ) then
    return false;
  end if;
  delete from app.memberships m using app.users u
  where u.id = m.user_id and m.org_id = app.current_org_id() and u.email = lower(trim(p_email)) and m.role = p_role;
  return true;
end $$;

revoke execute on function app.org_members(), app.add_member(text, text), app.remove_member(text, text) from public;
grant execute on function app.org_members(), app.add_member(text, text), app.remove_member(text, text) to ream_app;
