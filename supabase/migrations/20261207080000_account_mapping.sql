-- The chart of accounts is mapped per organization.
--
-- AppFolio lets every account number its own chart, so which account is rent, operating cash or the lender escrow is a
-- setting of the organization (app.account_mapping), not a number in a view. Organizations that already hold a chart are
-- given the numbering the views assumed until now, so their figures do not change. A new organization gets none.

create table app.account_mapping (
  org_id         uuid not null default app.current_org_id() references app.orgs (id) on delete cascade,
  account_number text not null check (account_number <> ''),
  role           text check (role in (
    'rent_income', 'parking_income', 'operating_cash', 'deposit_cash', 'reserve_cash', 'deposit_liability',
    'interest', 'principal', 'escrow', 'capital_asset', 'capital_other', 'loan', 'card_payable')),
  expense_group  text check (expense_group in (
    'repairs_and_maintenance', 'unit_turns', 'utilities', 'insurance_and_taxes', 'management_and_leasing',
    'professional_and_admin', 'other_operating')),
  primary key (org_id, account_number),
  check (role is not null or expense_group is not null)
);
comment on table app.account_mapping is 'What each account number in an organization''s chart is used for, and which expense group it is in. Edited at /settings/accounts.';

alter table app.account_mapping enable row level security;
revoke all on app.account_mapping from anon, authenticated;
create policy org_isolation on app.account_mapping
  using (org_id = (select app.current_org_id())) with check (org_id = (select app.current_org_id()));
grant select, insert, update, delete on app.account_mapping to ream_app;
grant select on app.account_mapping to ream_worker; -- the rebuild reads it

-- ---------------------------------------------------------------- organizations that already have a chart

-- One-time: what the views hardcoded before this migration, applied to the accounts each organization actually has.
insert into app.account_mapping (org_id, account_number, role, expense_group)
with chart as (
  select distinct on (org_id, number) org_id, number, name, appfolio_type
  from (
    select org_id, payload->>'number' as number, trim(payload->>'account_name') as name, payload->>'account_type' as appfolio_type, 0 as source
    from bronze.current_rows where report = 'chart_of_accounts'
    union all
    -- The rent ledger matched the tenant ledger's own account number, with or without a chart row.
    select org_id, split_part(payload->>'account', ' - ', 1), null, null, 1
    from bronze.current_rows where report = 'resident_financial_activity' and split_part(payload->>'account', ' - ', 1) = '4100'
  ) x
  where nullif(number, '') is not null
  order by org_id, number, source
),
r as (
  select org_id, number, appfolio_type,
    case when number ~ '^[0-9]+' then substring(number from '^[0-9]+')::int end as num,
    case
      when number = '4100' then 'rent_income'
      when number = '4108' then 'parking_income'
      when number = '1150' then 'operating_cash'
      when number = '1160' then 'deposit_cash'
      when number = '1170' then 'reserve_cash'
      when number = '2101' then 'deposit_liability'
      -- Income and Expense types took precedence over these numbers, and still do here.
      when coalesce(appfolio_type, '') not in ('Income', 'Other Income', 'Expense') and number in ('6121', '6121.01') then 'interest'
      when coalesce(appfolio_type, '') not in ('Income', 'Other Income', 'Expense') and number = '6122' then 'principal'
      when coalesce(appfolio_type, '') not in ('Income', 'Other Income', 'Expense') and number = '6124' then 'escrow'
      when number in ('1710', '1711', '1721') then 'capital_asset' -- counted in a building's cost
      when number ~ '^17' then 'capital_other' -- capital in cash movements only
      when number in ('2600', '2610') then 'loan'
      when name ~* 'due to forte' then 'card_payable'
    end as role
  from chart
),
g as (
  select org_id, number, role,
    case when appfolio_type = 'Expense' and role is distinct from 'rent_income' then
      case
        when num between 6082 and 6082 then 'unit_turns'
        when num between 6171 and 6175 then 'utilities'
        when num in (6091, 6161) then 'insurance_and_taxes'
        when num between 6111 and 6115 or num = 7080 then 'management_and_leasing'
        when num in (6101, 6102, 6192) then 'professional_and_admin'
        when num between 6071 and 6078 or num between 6131 and 6151 or num in (6193, 6195, 6197, 6198, 6216) or num between 7000 and 7099 then 'repairs_and_maintenance'
        else 'other_operating'
      end
    end as expense_group
  from r
)
select org_id, number, role, expense_group from g where role is not null or expense_group is not null;

-- A cost-type rule that assumed one numbering. New organizations no longer get it; those with a chart keep theirs.
delete from app.cost_type_rule_defaults where match_field = 'account_number';
delete from app.cost_type_rules r
where r.match_field = 'account_number' and r.pattern = '^7'
  and not exists (select 1 from bronze.current_rows c where c.org_id = r.org_id and c.report = 'chart_of_accounts');

-- ---------------------------------------------------------------- views read the mapping

create or replace view silver.accounts_source with (security_invoker = true) as
with a as (
  select org_id,
         silver.big(payload->>'gl_account_id') as account_id,
         payload->>'number' as number,
         trim(payload->>'account_name') as name,
         payload->>'account_type' as appfolio_type
  from bronze.current_rows where report = 'chart_of_accounts'
),
c as (
  select a.*, m.expense_group as mapped_group,
    case
      when m.role = 'rent_income' then 'rent_income'
      when m.role = 'interest' then 'debt_interest'
      when m.role = 'principal' then 'debt_principal'
      when m.role = 'escrow' then 'mortgage_escrow'
      when a.appfolio_type in ('Income', 'Other Income') then 'other_income'
      when a.appfolio_type = 'Expense' then 'operating_expense'
      when a.appfolio_type = 'Capital' and a.name ilike '%distribution%' then 'owner_distribution'
      when a.appfolio_type = 'Capital' and a.name ilike '%contribution%' then 'owner_contribution'
      when a.appfolio_type = 'Cash' then 'cash'
      else 'balance_sheet'
    end as account_class
  from a
  left join app.account_mapping m on m.org_id = a.org_id and m.account_number = a.number
)
select account_id, number, name, appfolio_type, account_class,
  case when account_class = 'operating_expense' then coalesce(mapped_group, 'other_operating') end as expense_group,
  org_id
from c;

-- role is appended after org_id: a view can only gain columns at the end.
create or replace view gold.cash_balance_monthly with (security_invoker = true) as
with a as (
  select s.org_id, s.account_id, s.number, s.name, s.account_class, m.role
  from silver.accounts s
  join app.account_mapping m on m.org_id = s.org_id and m.account_number = s.number
  where m.role in ('operating_cash', 'deposit_cash', 'reserve_cash', 'deposit_liability', 'escrow')
), m as (
  select distinct org_id, month from silver.gl_lines
), p as (
  select org_id, property_id from silver.properties
), net as (
  select g.org_id, g.month, g.property_id, a.number,
         sum(case when a.role = 'deposit_liability' then g.credit - g.debit else g.debit - g.credit end) as amt
  from silver.gl_lines g join a on a.org_id = g.org_id and a.account_id = g.account_id
  group by 1, 2, 3, 4
)
select m.month, p.property_id, a.account_class,
       coalesce(sum(n.amt) over (partition by m.org_id, p.property_id, a.number order by m.month), 0) as balance,
       a.number, a.name,
       m.org_id,
       a.role
from m
join p on p.org_id = m.org_id
join a on a.org_id = m.org_id
left join net n on n.org_id = m.org_id and n.month = m.month and n.number = a.number and n.property_id = p.property_id;

-- An organization may book rent to several accounts: one ledger row per tenant and month, whatever the number.
create or replace view gold.rent_ledger with (security_invoker = true) as
with t as (
  select s.org_id, s.month, s.property_id, s.property_name, s.unit_name, s.occupancy_name,
         sum(s.opening) as opening, sum(s.charges) as charges, sum(s.payments) as payments, sum(s.ending) as ending
  from silver.tenant_ledger_monthly s
  where s.property_id is not null
    and exists (select 1 from app.account_mapping m
                where m.org_id = s.org_id and m.account_number = s.account_number and m.role = 'rent_income')
  group by s.org_id, s.month, s.property_id, s.property_name, s.unit_name, s.occupancy_name
), l as (
  select t.*, -t.payments as paid,
    t.property_name || '|' || t.unit_name || '|' || t.occupancy_name as ledger_key,
    first_value(t.opening) over w as first_opening,
    coalesce(sum(t.charges) over (partition by t.org_id, t.property_id, t.unit_name, t.occupancy_name order by t.month
      rows between unbounded preceding and 1 preceding), 0) as charges_before,
    sum(-t.payments) over w as paid_through,
    sum(-t.payments) over (partition by t.org_id, t.property_id, t.unit_name, t.occupancy_name) as paid_total
  from t
  window w as (partition by t.org_id, t.property_id, t.unit_name, t.occupancy_name order by t.month)
), a as (
  select *,
    greatest(first_opening, 0) + charges_before as owed_before,
    greatest(-first_opening, 0) as credit_before
  from l
)
select month, property_id, property_name, unit_name, occupancy_name, ledger_key, opening, charges, paid, ending,
  (charges <> 0 or paid <> 0) as is_active,
  least(greatest(paid, 0), greatest(opening, 0)) as paid_to_prior_balance,
  least(greatest(paid - greatest(opening, 0), 0), greatest(charges - greatest(-opening, 0), 0)) as paid_to_current_charge,
  greatest(paid - greatest(opening, 0) - greatest(charges - greatest(-opening, 0), 0), 0) as prepaid_added,
  least(greatest(credit_before + paid_through - owed_before, 0), greatest(charges, 0)) as charge_paid_by_month_end,
  least(greatest(credit_before + paid_total - owed_before, 0), greatest(charges, 0)) as charge_paid_to_date,
  org_id
from a;

create or replace view gold.cost_lines_source with (security_invoker = true) as
with lines as (
  select d.org_id, d.txn_id, d.txn_detail_id, d.property_id, d.post_date, d.net_debit as amount, d.txn_type,
         d.party_name as vendor, d.description,
         a.account_id, a.number as account_number, a.name as account_name, a.account_class, a.expense_group
  from silver.gl_detail d join silver.accounts a on a.org_id = d.org_id and a.account_id = d.account_id
  where a.account_class in ('operating_expense', 'debt_interest', 'debt_principal', 'mortgage_escrow', 'owner_distribution')
),
paid as (
  select g.org_id, g.txn_id,
         bool_or(m.role = 'card_payable') as by_card,
         bool_or(m.role = 'escrow' and g.credit > 0) as from_escrow,
         bool_or(m.role = 'operating_cash') as from_operating_cash
  from silver.gl_lines g
  join silver.accounts a on a.org_id = g.org_id and a.account_id = g.account_id
  left join app.account_mapping m on m.org_id = a.org_id and m.account_number = a.number
  where (g.org_id, g.txn_id) in (select org_id, txn_id from lines)
  group by 1, 2
)
select l.txn_id, l.txn_detail_id, l.property_id, l.post_date, to_char(date_trunc('month', l.post_date), 'YYYY-MM') as month,
       l.amount, l.txn_type, l.vendor, l.description, l.account_id, l.account_number, l.account_name, l.account_class, l.expense_group,
       coalesce(r.cost_type, 'Unclassified') as cost_type,
       case when p.by_card then 'Management company card'
            when p.from_escrow then 'Escrow'
            when p.from_operating_cash then 'Operating cash'
            else 'Journal entry' end as paid_via,
       l.org_id
from lines l
left join paid p on p.org_id = l.org_id and p.txn_id = l.txn_id
left join lateral (
  select r.cost_type from app.cost_type_rules r
  where r.org_id = l.org_id and r.pattern <> '' and case r.match_field
          when 'account_number' then l.account_number ~* r.pattern
          when 'account_name'   then l.account_name ~* r.pattern
          when 'account_class'  then l.account_class ~* r.pattern
          when 'expense_group'  then coalesce(l.expense_group, '') ~* r.pattern
          when 'vendor'         then coalesce(l.vendor, '') ~* r.pattern
          when 'description'    then coalesce(l.description, '') ~* r.pattern end
  order by r.priority, r.id limit 1
) r on true;

-- ---------------------------------------------------------------- rebuild after the mapping changes

-- The app may rebuild its own organization's derived tables, from the accounts onward, after saving the mapping.
create function silver.refresh_accounts() returns void language plpgsql security definer set search_path = '' as $$
begin
  if app.current_org_id() is null then raise exception 'app.org_id is not set'; end if;
  perform silver.rebuild(app.current_org_id(), (select position from silver.derived_tables where name = 'silver.accounts'));
end $$;
revoke execute on function silver.refresh_accounts() from public;
grant execute on function silver.refresh_accounts() to ream_app;

analyze app.account_mapping;
select silver.refresh_all();
