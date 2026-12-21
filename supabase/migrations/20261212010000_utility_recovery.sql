-- Utility recovery: how much of the water and sewer bills is billed back to tenants.
--
-- Which accounts hold the bill (a cost) and which hold the back-billing (a recovery) is a setting of the organization,
-- the same shape as the cost-type rules: a pattern on the account number or name. A new organization gets generic
-- starting patterns from standard chart-of-accounts wording; change them with a local statement. Account numbers and
-- names of a real chart are never in this file.

create table app.utility_recovery_rules (
  id          bigint generated always as identity primary key,
  org_id      uuid not null default app.current_org_id() references app.orgs (id) on delete cascade,
  kind        text not null check (kind in ('cost', 'recovery')),
  match_field text not null check (match_field in ('account_number', 'account_name')),
  pattern     text not null check (pattern <> ''),  -- case-insensitive regular expression
  note        text,
  created_at  timestamptz not null default now()
);
comment on table app.utility_recovery_rules is 'Which accounts count as the water and sewer bill (cost: expense accounts) and which as back-billed to tenants (recovery: income accounts). An account matching any rule of its kind counts.';
create index utility_recovery_rules_org_idx on app.utility_recovery_rules (org_id, kind);

alter table app.utility_recovery_rules enable row level security;
revoke all on app.utility_recovery_rules from anon, authenticated;
create policy org_isolation on app.utility_recovery_rules
  using (org_id = (select app.current_org_id())) with check (org_id = (select app.current_org_id()));
grant select on app.utility_recovery_rules to ream_app, ream_worker;

-- Starting rules for a new organization. Reimbursement fees and other income are left out on purpose: only water and
-- sewer back-billing counts as recovery until the owner decides otherwise.
create table app.utility_recovery_rule_defaults (
  kind        text not null,
  match_field text not null,
  pattern     text not null,
  note        text
);
alter table app.utility_recovery_rule_defaults enable row level security;
revoke all on app.utility_recovery_rule_defaults from anon, authenticated;
insert into app.utility_recovery_rule_defaults (kind, match_field, pattern, note) values
  ('cost',     'account_name', '^(water|sewer)\y',                 'Expense accounts named Water or Sewer'),
  ('recovery', 'account_name', '^utilit(y|ies)\W+(water|sewer)\y', 'Income accounts named like "Utilities - water"');

-- Organizations that exist already get the same starting rules.
insert into app.utility_recovery_rules (org_id, kind, match_field, pattern, note)
select o.id, d.kind, d.match_field, d.pattern, d.note from app.orgs o cross join app.utility_recovery_rule_defaults d;

create or replace function app.create_org(p_slug text, p_name text) returns uuid language plpgsql set search_path = '' as $$
declare
  new_id uuid;
begin
  insert into app.orgs (slug, name) values (p_slug, p_name) returning id into new_id;
  insert into app.settings (org_id, key, value, note) select new_id, key, value, note from app.setting_defaults;
  insert into app.cost_type_rules (org_id, priority, match_field, pattern, cost_type, note)
    select new_id, priority, match_field, pattern, cost_type, note from app.cost_type_rule_defaults;
  insert into app.utility_recovery_rules (org_id, kind, match_field, pattern, note)
    select new_id, kind, match_field, pattern, note from app.utility_recovery_rule_defaults;
  return new_id;
end $$;

-- One row per organization, building and month with a utility cost or a recovery.
-- cost: expense accounts the rules call the utility bill, debit minus credit.
-- recovered: other-income accounts the rules call back-billing, credit minus debit.
create view gold.utility_recovery_monthly with (security_invoker = true) as
with a as (
  select s.org_id, s.account_id,
         case when s.account_class = 'operating_expense' then 'cost' else 'recovery' end as kind
  from silver.accounts s
  where s.account_class in ('operating_expense', 'other_income')
    and exists (
      select 1 from app.utility_recovery_rules r
      where r.org_id = s.org_id
        and r.kind = case when s.account_class = 'operating_expense' then 'cost' else 'recovery' end
        and case r.match_field when 'account_number' then s.number ~* r.pattern else s.name ~* r.pattern end)
)
select g.month, g.property_id,
       coalesce(sum(g.debit - g.credit) filter (where a.kind = 'cost'), 0) as cost,
       coalesce(sum(g.credit - g.debit) filter (where a.kind = 'recovery'), 0) as recovered,
       g.org_id
from silver.gl_lines g
join a on a.org_id = g.org_id and a.account_id = g.account_id
group by g.org_id, g.month, g.property_id;

grant select on gold.utility_recovery_monthly to ream_app, ream_worker;
