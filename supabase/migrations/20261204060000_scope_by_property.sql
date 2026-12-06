-- Property and portfolio scope: the dashboards can be narrowed to one property or one portfolio
-- (an owner entity within the Warray group), so every view they read needs a property_id.

-- Portfolio (owner entity) on each property. New columns go last so the view can be replaced in place.
create or replace view silver.properties as
select silver.big(payload->>'property_id') as property_id,
       payload->>'property_name' as property_name,
       silver.big(payload->>'units')::int as unit_count,
       silver.money(payload->>'sqft') as sqft,
       nullif(payload->>'year_built', '')::int as year_built,
       silver.money(payload->>'management_fee_percent') as management_fee_percent,
       silver.big(payload->>'portfolio_id') as portfolio_id,
       payload->>'portfolio' as portfolio_name
from bronze.current_rows where report = 'property_directory';

-- Rent ledger and its monthly roll-up, now by property.
drop view gold.rent_collection_monthly;
drop view gold.rent_ledger;

create view gold.rent_ledger as
with l as (
  select t.*, p.property_id, -t.payments as paid,
    t.property_name || '|' || t.unit_name || '|' || t.occupancy_name as ledger_key,
    first_value(t.opening) over w as first_opening,
    coalesce(sum(t.charges) over (partition by t.property_name, t.unit_name, t.occupancy_name order by t.month
      rows between unbounded preceding and 1 preceding), 0) as charges_before,
    sum(-t.payments) over w as paid_through,
    sum(-t.payments) over (partition by t.property_name, t.unit_name, t.occupancy_name) as paid_total
  from silver.tenant_ledger_monthly t
  join silver.properties p on p.property_name = t.property_name
  where t.account_number = '4100'
  window w as (partition by t.property_name, t.unit_name, t.occupancy_name order by t.month)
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
  least(greatest(credit_before + paid_total - owed_before, 0), greatest(charges, 0)) as charge_paid_to_date
from a;

create view gold.rent_collection_monthly as
select month, property_id,
  sum(charges) as scheduled,
  sum(paid) as collected_in_month,
  sum(charge_paid_by_month_end) as collected_by_month_end,
  sum(charge_paid_to_date) as collected_to_date,
  sum(paid_to_prior_balance) as arrears_collected,
  sum(paid_to_current_charge) as paid_to_current,
  sum(prepaid_added) as prepaid_added,
  coalesce(sum(greatest(ending, 0)) filter (where is_active), 0) as arrears_current,
  coalesce(sum(greatest(ending, 0)) filter (where not is_active), 0) as balance_former_tenants
from gold.rent_ledger group by month, property_id;

-- Cash and deposit balances by property.
drop view gold.cash_balance_monthly;
create view gold.cash_balance_monthly as
with a as (
  select account_id, number, name, account_class from silver.accounts where number in ('1150', '1160', '1170', '2101')
), m as (
  select distinct month from silver.gl_lines
), p as (
  select property_id from silver.properties
), net as (
  select g.month, g.property_id, a.number,
         sum(case when a.account_class = 'cash' then g.debit - g.credit else g.credit - g.debit end) as amt
  from silver.gl_lines g join a using (account_id)
  group by 1, 2, 3
)
select m.month, p.property_id, a.account_class,
       coalesce(sum(n.amt) over (partition by p.property_id, a.number order by m.month), 0) as balance,
       a.number, a.name
from m cross join p cross join a
left join net n on n.month = m.month and n.number = a.number and n.property_id = p.property_id;
