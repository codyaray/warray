-- The rent ledger matched tenant ledger rows to properties by name, and AppFolio leaves the name blank for some
-- buildings, so their rent was missing. The tenant ledger report has no ids, but its unit_address is the unit
-- directory's, which has the property_id. Match on that, and on the name only for an address the directory lacks.
-- As in the other views, row-level security (security_invoker) keeps the joins to one organization.
create or replace view silver.tenant_ledger_monthly with (security_invoker = true) as
select (t.scope || '-01')::date as month,
       coalesce(nullif(t.payload->>'property_name', ''), p.property_name) as property_name,
       t.payload->>'unit_name' as unit_name,
       t.payload->>'occupancy_name' as occupancy_name,
       t.payload->>'account' as account,
       split_part(t.payload->>'account', ' - ', 1) as account_number,
       coalesce(silver.money(t.payload->>'sum_start_date'), 0) as opening,
       coalesce(silver.money(t.payload->>'sum_charges'), 0) as charges,
       coalesce(silver.money(t.payload->>'sum_payments'), 0) as payments,
       coalesce(silver.money(t.payload->>'sum_end_date'), 0) as ending,
       silver.dt(t.payload->>'last_receipt_date') as last_receipt,
       coalesce(u.property_id, n.property_id) as property_id
from bronze.current_rows t
left join (
  select distinct on (payload->>'unit_address')
         payload->>'unit_address' as unit_address, silver.big(payload->>'property_id') as property_id
  from bronze.current_rows
  where report = 'unit_directory' and nullif(payload->>'unit_address', '') is not null
  order by payload->>'unit_address', last_seen_at desc
) u on u.unit_address = t.payload->>'unit_address'
left join silver.properties n on n.property_name = nullif(t.payload->>'property_name', '')
left join silver.properties p on p.property_id = u.property_id
where t.report = 'resident_financial_activity';

-- Same columns as before; the property now comes with the tenant ledger row.
create or replace view gold.rent_ledger with (security_invoker = true) as
with l as (
  select t.*, -t.payments as paid,
    t.property_name || '|' || t.unit_name || '|' || t.occupancy_name as ledger_key,
    first_value(t.opening) over w as first_opening,
    coalesce(sum(t.charges) over (partition by t.property_id, t.unit_name, t.occupancy_name order by t.month
      rows between unbounded preceding and 1 preceding), 0) as charges_before,
    sum(-t.payments) over w as paid_through,
    sum(-t.payments) over (partition by t.property_id, t.unit_name, t.occupancy_name) as paid_total
  from silver.tenant_ledger_monthly t
  where t.account_number = '4100' and t.property_id is not null
  window w as (partition by t.property_id, t.unit_name, t.occupancy_name order by t.month)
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
