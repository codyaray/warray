-- Rent ledger: what was scheduled (charged) each month and how payments are allocated to it.
-- Source: AppFolio's resident_financial_activity, one row per ledger (property, unit, occupancy,
-- account) per month with opening balance, charges, payments and ending balance.
-- Allocation rule (first in, first out): a payment first clears the oldest unpaid balance, then the
-- current month's charge; anything left over is a prepayment that covers future charges.

create view silver.tenant_ledger_monthly as
select (scope || '-01')::date as month,
       payload->>'property_name' as property_name,
       payload->>'unit_name' as unit_name,
       payload->>'occupancy_name' as occupancy_name,
       payload->>'account' as account,
       split_part(payload->>'account', ' - ', 1) as account_number,
       coalesce(silver.money(payload->>'sum_start_date'), 0) as opening,
       coalesce(silver.money(payload->>'sum_charges'), 0) as charges,
       coalesce(silver.money(payload->>'sum_payments'), 0) as payments,
       coalesce(silver.money(payload->>'sum_end_date'), 0) as ending,
       silver.dt(payload->>'last_receipt_date') as last_receipt
from bronze.current_rows where report = 'resident_financial_activity';

-- Rent only (account 4100), with the FIFO allocation worked out per ledger and month.
create view gold.rent_ledger as
with l as (
  select *,
    property_name || '|' || unit_name || '|' || occupancy_name as ledger_key,
    first_value(opening) over w_all as first_opening,
    coalesce(sum(charges) over (partition by property_name, unit_name, occupancy_name order by month
      rows between unbounded preceding and 1 preceding), 0) as charges_before,
    sum(payments) over (partition by property_name, unit_name, occupancy_name order by month) as payments_through,
    sum(payments) over (partition by property_name, unit_name, occupancy_name) as payments_total
  from silver.tenant_ledger_monthly
  where account_number = '4100'
  window w_all as (partition by property_name, unit_name, occupancy_name order by month)
), a as (
  select *,
    -- Charges that existed before the first month we see (a positive opening balance), and credit that
    -- was already paid in (a negative opening balance), join the sequence ahead of the first month.
    greatest(first_opening, 0) + charges_before as owed_before,
    greatest(-first_opening, 0) as credit_before
  from l
)
select month, property_name, unit_name, occupancy_name, ledger_key, opening, charges, payments, ending,
  -- Of this month's payments: how much went to older balances, to this month's charge, or is left as prepayment.
  least(payments, greatest(opening, 0)) as paid_to_prior_balance,
  least(greatest(payments - greatest(opening, 0), 0), greatest(charges - greatest(-opening, 0), 0)) as paid_to_current_charge,
  -- This month's charge, as paid by the end of the month and as paid by today.
  least(greatest(credit_before + payments_through - owed_before, 0), charges) as charge_paid_by_month_end,
  least(greatest(credit_before + payments_total - owed_before, 0), charges) as charge_paid_to_date,
  greatest(ending, 0) as arrears_end
from a;

create view gold.rent_collection_monthly as
select month,
  sum(charges) as scheduled,
  sum(payments) as collected_in_month,
  sum(charge_paid_by_month_end) as collected_by_month_end,
  sum(charge_paid_to_date) as collected_to_date,
  sum(paid_to_prior_balance) as arrears_collected,
  sum(arrears_end) as arrears_end
from gold.rent_ledger group by month;
