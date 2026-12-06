-- Rent ledger v2. Corrections found by checking against AppFolio's own totals:
--  * AppFolio reports payments as negative numbers; here "paid" is positive.
--  * Ledgers of former tenants keep unpaid balances for years with no activity. They are not
--    current arrears (AppFolio's aging report leaves them out), so they are reported separately.

drop view gold.rent_collection_monthly;
drop view gold.rent_ledger;

create view gold.rent_ledger as
with l as (
  select *, -payments as paid,
    property_name || '|' || unit_name || '|' || occupancy_name as ledger_key,
    first_value(opening) over w as first_opening,
    coalesce(sum(charges) over (partition by property_name, unit_name, occupancy_name order by month
      rows between unbounded preceding and 1 preceding), 0) as charges_before,
    sum(-payments) over w as paid_through,
    sum(-payments) over (partition by property_name, unit_name, occupancy_name) as paid_total
  from silver.tenant_ledger_monthly
  where account_number = '4100'
  window w as (partition by property_name, unit_name, occupancy_name order by month)
), a as (
  select *,
    -- Charges that existed before the first month we see (a positive opening balance) join the queue
    -- ahead of it; a negative opening balance is credit already paid in.
    greatest(first_opening, 0) + charges_before as owed_before,
    greatest(-first_opening, 0) as credit_before
  from l
)
select month, property_name, unit_name, occupancy_name, ledger_key, opening, charges, paid, ending,
  (charges <> 0 or paid <> 0) as is_active,
  -- Where this month's payments went (oldest balance first).
  least(greatest(paid, 0), greatest(opening, 0)) as paid_to_prior_balance,
  least(greatest(paid - greatest(opening, 0), 0), greatest(charges - greatest(-opening, 0), 0)) as paid_to_current_charge,
  greatest(paid - greatest(opening, 0) - greatest(charges - greatest(-opening, 0), 0), 0) as prepaid_added,
  -- This month's charge, as paid by the end of the month and as paid by today.
  least(greatest(credit_before + paid_through - owed_before, 0), greatest(charges, 0)) as charge_paid_by_month_end,
  least(greatest(credit_before + paid_total - owed_before, 0), greatest(charges, 0)) as charge_paid_to_date
from a;

create view gold.rent_collection_monthly as
select month,
  sum(charges) as scheduled,
  sum(paid) as collected_in_month,
  sum(charge_paid_by_month_end) as collected_by_month_end,
  sum(charge_paid_to_date) as collected_to_date,
  sum(paid_to_prior_balance) as arrears_collected,
  sum(paid_to_current_charge) as paid_to_current,
  sum(prepaid_added) as prepaid_added,
  coalesce(sum(greatest(ending, 0)) filter (where is_active), 0) as arrears_current,
  coalesce(sum(greatest(ending, 0)) filter (where not is_active), 0) as balance_former_tenants
from gold.rent_ledger group by month;
