-- Every view carries org_id, and every join, grouping, window and subquery stays inside one organization.
--
-- Row-level security still decides who sees which rows. Until now it was also the only thing keeping two organizations'
-- rows from being combined: AppFolio ids are unique per account only, so a reader that bypasses row-level security (the
-- table owner, a script, a future security definer function) got organizations joined to each other. Now it cannot.
--
-- org_id is appended as the last column, so each view is replaced in place. `security_invoker` is restated every time:
-- `create or replace view` drops it otherwise.

-- ---------------------------------------------------------------- Bronze

create or replace view bronze.current_rows with (security_invoker = true) as
select r.report, r.scope, r.payload, r.first_seen_at, r.last_seen_at, l.group_id, r.org_id
from bronze.appfolio_report_rows r
join (
  select org_id, report, scope, max(id) as run_id,
         (params #>> '{properties,property_groups_ids,0}')::int as group_id
  from bronze.sync_runs
  where status = 'ok'
  group by org_id, report, scope, (params #>> '{properties,property_groups_ids,0}')::int
) l on l.org_id = r.org_id and l.report = r.report and l.scope = r.scope and r.last_seen_run_id = l.run_id;

-- ---------------------------------------------------------------- Silver: one report each

create or replace view silver.accounts_source with (security_invoker = true) as
with a as (
  select org_id,
         silver.big(payload->>'gl_account_id') as account_id,
         payload->>'number' as number,
         trim(payload->>'account_name') as name,
         payload->>'account_type' as appfolio_type,
         case when payload->>'number' ~ '^[0-9]+' then substring(payload->>'number' from '^[0-9]+')::int end as num
  from bronze.current_rows where report = 'chart_of_accounts'
)
select account_id, number, name, appfolio_type,
  case
    when number = '4100' then 'rent_income'
    when appfolio_type in ('Income', 'Other Income') then 'other_income'
    when appfolio_type = 'Expense' then 'operating_expense'
    when number in ('6121', '6121.01') then 'debt_interest'
    when number = '6122' then 'debt_principal'
    when number = '6124' then 'mortgage_escrow'
    when appfolio_type = 'Capital' and name ilike '%distribution%' then 'owner_distribution'
    when appfolio_type = 'Capital' and name ilike '%contribution%' then 'owner_contribution'
    when appfolio_type = 'Cash' then 'cash'
    else 'balance_sheet'
  end as account_class,
  case when appfolio_type = 'Expense' then
    case
      when num between 6082 and 6082 then 'unit_turns'
      when num between 6171 and 6175 then 'utilities'
      when num in (6091, 6161) then 'insurance_and_taxes'
      when num between 6111 and 6115 or num = 7080 then 'management_and_leasing'
      when num in (6101, 6102, 6192) then 'professional_and_admin'
      when num between 6071 and 6078 or num between 6131 and 6151 or num in (6193, 6195, 6197, 6198, 6216) or num between 7000 and 7099 then 'repairs_and_maintenance'
      else 'other_operating'
    end
  end as expense_group,
  org_id
from a;

create or replace view silver.gl_lines_source with (security_invoker = true) as
select silver.big(payload->>'txn_id') as txn_id,
       silver.big(payload->>'txn_detail_id') as txn_detail_id,
       silver.big(payload->>'account_id') as account_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       silver.big(payload->>'occupancy_id') as occupancy_id,
       silver.dt(payload->>'post_date') as post_date,
       date_trunc('month', silver.dt(payload->>'post_date'))::date as month,
       coalesce(silver.money(payload->>'debit'), 0) as debit,
       coalesce(silver.money(payload->>'credit'), 0) as credit,
       payload->>'type' as txn_type,
       org_id
from bronze.current_rows where report = 'general_ledger';

create or replace view silver.gl_detail with (security_invoker = true) as
select silver.big(payload->>'txn_id') as txn_id,
       silver.big(payload->>'txn_detail_id') as txn_detail_id,
       silver.big(payload->>'account_id') as account_id,
       silver.big(payload->>'property_id') as property_id,
       silver.dt(payload->>'post_date') as post_date,
       coalesce(silver.money(payload->>'debit'), 0) - coalesce(silver.money(payload->>'credit'), 0) as net_debit,
       payload->>'type' as txn_type,
       payload->>'party_type' as party_type,
       payload->>'party_name' as party_name,
       payload->>'description' as description,
       payload->>'remarks' as remarks,
       payload->>'reference' as reference,
       org_id
from bronze.current_rows where report = 'general_ledger';

create or replace view silver.occupancies_source with (security_invoker = true) as
select silver.big(payload->>'occupancy_id') as occupancy_id,
       silver.big(payload->>'unit_id') as unit_id,
       silver.big(payload->>'property_id') as property_id,
       min(silver.dt(payload->>'move_in')) as move_in,
       case when count(*) filter (where nullif(payload->>'move_out', '') is null) > 0 then null
            else max(silver.dt(payload->>'move_out')) end as move_out,
       min(silver.dt(payload->>'lease_from')) as lease_from,
       max(silver.dt(payload->>'lease_to')) as lease_to,
       max(silver.money(payload->>'rent')) as rent,
       max(silver.dt(payload->>'last_lease_renewal')) as last_lease_renewal,
       org_id
from bronze.current_rows where report = 'tenant_directory'
group by org_id, 1, 2, 3;

create or replace view silver.work_orders with (security_invoker = true) as
select silver.big(payload->>'work_order_id') as work_order_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       payload->>'status' as status,
       payload->>'priority' as priority,
       payload->>'work_order_type' as work_order_type,
       silver.dt(payload->>'created_at') as created_on,
       silver.dt(payload->>'completed_on') as completed_on,
       silver.dt(payload->>'work_completed_on') as work_done_on,
       silver.dt(payload->>'canceled_on') as canceled_on,
       silver.big(payload->>'vendor_id') as vendor_id,
       silver.money(payload->>'amount') as amount,
       silver.big(payload->>'unit_turn_id') as unit_turn_id,
       payload->>'work_order_issue' as issue,
       silver.big(payload->>'occupancy_id') as occupancy_id,
       org_id
from bronze.current_rows where report = 'work_order';

create or replace view silver.unit_turns with (security_invoker = true) as
select nullif(payload->>'unit_turn_id', '')::bigint as unit_turn_id,
       silver.big(payload->>'unit_id') as unit_id,
       silver.big(payload->>'property_id') as property_id,
       silver.dt(payload->>'move_out_date') as move_out_date,
       silver.dt(payload->>'turn_end_date') as turn_end_date,
       silver.dt(payload->>'expected_move_in_date') as expected_move_in_date,
       nullif(payload->>'total_days_to_complete', '')::numeric as days_to_complete,
       nullif(payload->>'target_days_to_complete', '')::numeric as target_days,
       silver.money(payload->>'total_billed') as total_billed,
       org_id
from bronze.current_rows where report = 'unit_turn_detail';

create or replace view silver.bills with (security_invoker = true) as
select silver.big(payload->>'txn_id') as txn_id,
       silver.big(payload->>'payable_invoice_detail_id') as bill_line_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'vendor_id') as vendor_id,
       payload->>'payee_name' as payee_name,
       payload->>'account_name' as account_name,
       payload->>'approval_status' as approval_status,
       silver.dt(payload->>'bill_date') as bill_date,
       silver.dt(payload->>'due_date') as due_date,
       silver.dt(payload->>'payment_date') as payment_date,
       silver.money(payload->>'paid') as paid,
       silver.money(payload->>'unpaid') as unpaid,
       silver.big(payload->>'work_order_id') as work_order_id,
       nullif(trim(payload->>'account_number'), '') as account_number,
       nullif(trim(payload->>'check_number'), '') as check_number,
       org_id
from bronze.current_rows where report = 'bill_detail';

create or replace view silver.leads with (security_invoker = true) as
select silver.big(payload->>'guest_card_id') as lead_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       left(payload->>'received', 10)::date as received_on,
       coalesce(nullif(payload->>'source', ''), 'No Source Recorded') as source,
       payload->>'status' as status,
       payload->>'lead_type' as lead_type,
       org_id
from bronze.current_rows where report = 'guest_cards';

create or replace view silver.applications with (security_invoker = true) as
select silver.big(payload->>'rental_application_id') as application_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       left(payload->>'received', 10)::date as received_on,
       payload->>'status' as status,
       payload->>'application_status' as application_status,
       silver.dt(payload->>'approved_at') as approved_on,
       silver.dt(payload->>'decision_made_at') as decided_on,
       silver.dt(payload->>'move_in_date') as move_in_date,
       nullif(payload->>'time_to_conversion', '')::numeric as days_to_conversion,
       coalesce(nullif(payload->>'lead_source', ''), 'No Source Recorded') as source,
       org_id
from bronze.current_rows where report = 'rental_applications';

create or replace view silver.loans with (security_invoker = true) as
select silver.big(payload->>'loan_id') as loan_id,
       silver.big(payload->>'property_id') as property_id,
       payload->>'vendor' as lender,
       silver.money(payload->>'interest_rate') as interest_rate,
       silver.dt(payload->>'maturity_date') as maturity_date,
       org_id
from bronze.current_rows where report = 'loans';

create or replace view silver.budget_monthly with (security_invoker = true) as
select scope || '-01' as month_start,
       trim(payload->>'account_name') as line,
       silver.money(payload->>'mtd_actual') as actual,
       silver.money(payload->>'mtd_budget') as budget,
       silver.money(payload->>'ytd_actual') as ytd_actual,
       silver.money(payload->>'ytd_budget') as ytd_budget,
       org_id
from bronze.current_rows
where report = 'annual_budget_comparative'
  and trim(payload->>'account_name') in ('Total Operating Income', 'Total Operating Expense');

-- Each organization's own newest snapshot.
create or replace view silver.receivables with (security_invoker = true) as
select silver.big(r.payload->>'property_id') as property_id,
       silver.big(r.payload->>'unit_id') as unit_id,
       silver.big(r.payload->>'occupancy_id') as occupancy_id,
       r.payload->>'tenant_status' as tenant_status,
       silver.dt(r.payload->>'posting_date') as posting_date,
       silver.money(r.payload->>'amount_receivable') as amount_receivable,
       silver.money(r.payload->>'0_to30') as d0_30,
       silver.money(r.payload->>'30_to60') as d30_60,
       silver.money(r.payload->>'60_to90') as d60_90,
       silver.money(r.payload->>'90_plus') as d90_plus,
       r.org_id
from bronze.current_rows r
join (
  select org_id, max(scope) as scope from bronze.current_rows where report = 'aged_receivables_detail' group by org_id
) newest on newest.org_id = r.org_id and newest.scope = r.scope
where r.report = 'aged_receivables_detail';

-- ---------------------------------------------------------------- Silver: joined

create or replace view silver.properties with (security_invoker = true) as
select silver.big(p.payload->>'property_id') as property_id,
       coalesce(nullif(p.payload->>'property_name', ''), nullif(p.payload->>'property_street', ''), nullif(p.payload->>'property_address', '')) as property_name,
       (silver.big(p.payload->>'units') - coalesce(s.spaces, 0))::int as unit_count,
       silver.money(p.payload->>'sqft') as sqft,
       nullif(p.payload->>'year_built', '')::int as year_built,
       silver.money(p.payload->>'management_fee_percent') as management_fee_percent,
       silver.big(p.payload->>'portfolio_id') as portfolio_id,
       p.payload->>'portfolio' as portfolio_name,
       p.payload->>'property_street' as street,
       p.payload->>'property_city' as city,
       p.payload->>'property_state' as state,
       p.payload->>'property_zip' as zip,
       p.payload->>'property_type' as property_type,
       p.group_id as property_group_id,
       silver.money(p.payload->>'reserve') as reserve_required,
       silver.big(p.payload->>'units')::int as appfolio_unit_count,
       p.org_id
from bronze.current_rows p
left join (
  select org_id, silver.big(payload->>'property_id') as property_id, count(*)::int as spaces
  from bronze.current_rows
  where report = 'unit_directory' and payload->>'unit_name' ~* '(garage|parking|storage)'
  group by 1, 2
) s on s.org_id = p.org_id and s.property_id = silver.big(p.payload->>'property_id')
where p.report = 'property_directory';

create or replace view silver.units with (security_invoker = true) as
select u.unit_id, u.property_id, coalesce(u.property_name, p.property_name) as property_name, u.unit_name,
       u.market_rent, u.advertised_rent, u.bedrooms, u.sqft, u.created_on, u.rent_ready,
       r.status as rent_roll_status,
       coalesce(r.status !~ '^Vacant', false) as is_occupied,
       r.occupancy_id, r.rent, r.lease_from, r.lease_to, r.move_in, r.last_move_out, r.past_due,
       r.last_rent_increase, r.next_rent_increase,
       u.org_id
from (
  select org_id, silver.big(payload->>'unit_id') as unit_id, silver.big(payload->>'property_id') as property_id,
         nullif(payload->>'property_name', '') as property_name, payload->>'unit_name' as unit_name,
         silver.money(payload->>'market_rent') as market_rent, silver.money(payload->>'advertised_rent') as advertised_rent,
         nullif(payload->>'bedrooms', '')::numeric as bedrooms, nullif(payload->>'sqft', '')::numeric as sqft,
         silver.dt(payload->>'created_on') as created_on, (payload->>'rent_ready') = 'Yes' as rent_ready
  from bronze.current_rows where report = 'unit_directory'
) u
left join (
  select org_id, silver.big(payload->>'unit_id') as unit_id, payload->>'status' as status,
         silver.big(payload->>'occupancy_id') as occupancy_id, silver.money(payload->>'rent') as rent,
         silver.dt(payload->>'lease_from') as lease_from, silver.dt(payload->>'lease_to') as lease_to,
         silver.dt(payload->>'move_in') as move_in, silver.dt(payload->>'last_move_out') as last_move_out,
         silver.money(payload->>'past_due') as past_due,
         silver.dt(payload->>'last_rent_increase') as last_rent_increase, silver.dt(payload->>'next_rent_increase') as next_rent_increase
  from bronze.current_rows where report = 'rent_roll'
) r on r.org_id = u.org_id and r.unit_id = u.unit_id
left join (
  select distinct on (org_id, silver.big(payload->>'property_id'))
         org_id, silver.big(payload->>'property_id') as property_id,
         coalesce(nullif(payload->>'property_name', ''), nullif(payload->>'property_street', ''), nullif(payload->>'property_address', '')) as property_name
  from bronze.current_rows where report = 'property_directory'
  order by org_id, silver.big(payload->>'property_id'), last_seen_at desc
) p on p.org_id = u.org_id and p.property_id = u.property_id;

create or replace view silver.rentable_items with (security_invoker = true) as
select p.property_id, p.property_name,
       r.payload->>'rentable_item_name' as item_name,
       r.payload->>'type' as item_type,
       r.payload->>'description' as description,
       silver.money(r.payload->>'amount') as monthly_amount,
       r.payload->>'available' as availability,
       silver.big(r.payload->>'occupancy_id') as occupancy_id,
       silver.big(r.payload->>'unit_id') as unit_id,
       r.payload->>'unit' as unit_name,
       silver.dt(r.payload->>'start_date') as start_date,
       silver.dt(r.payload->>'end_date') as end_date,
       r.payload->>'gl_account' as gl_account,
       (nullif(r.payload->>'occupancy_id', '') is not null) as is_rented,
       r.org_id
from bronze.current_rows r
join silver.properties p on p.org_id = r.org_id and p.property_id = silver.big(r.payload->>'property_id')
where r.report = 'rentable_items';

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
       coalesce(u.property_id, n.property_id) as property_id,
       t.org_id
from bronze.current_rows t
left join (
  select distinct on (org_id, payload->>'unit_address')
         org_id, payload->>'unit_address' as unit_address, silver.big(payload->>'property_id') as property_id
  from bronze.current_rows
  where report = 'unit_directory' and nullif(payload->>'unit_address', '') is not null
  order by org_id, payload->>'unit_address', last_seen_at desc
) u on u.org_id = t.org_id and u.unit_address = t.payload->>'unit_address'
left join silver.properties n on n.org_id = t.org_id and n.property_name = nullif(t.payload->>'property_name', '')
left join silver.properties p on p.org_id = t.org_id and p.property_id = u.property_id
where t.report = 'resident_financial_activity';

create or replace view silver.unlinked_job_bills with (security_invoker = true) as
select b.txn_id, b.bill_line_id, b.property_id, b.payee_name, b.account_name, b.bill_date,
       'sug:' || b.property_id || '|' || b.account_name || '|' || coalesce(b.payee_name, '') || '|' || to_char(b.bill_date, 'YYYY-MM') as job_key,
       b.org_id
from silver.bills b
left join silver.accounts a on a.org_id = b.org_id and a.name = b.account_name
where b.work_order_id is null
  and (a.expense_group in ('repairs_and_maintenance', 'unit_turns') or b.account_name ~* 'capital|improvement')
  and b.account_name !~* 'landscap|management|distribution|clearing';

-- ---------------------------------------------------------------- Gold

create or replace view gold.pnl_monthly with (security_invoker = true) as
select g.month, g.property_id, a.account_class, a.expense_group, a.name as account_name,
       sum(case when a.account_class in ('rent_income', 'other_income', 'owner_contribution')
                then g.credit - g.debit else g.debit - g.credit end) as amount,
       g.org_id
from silver.gl_lines g
join silver.accounts a on a.org_id = g.org_id and a.account_id = g.account_id
where a.account_class not in ('balance_sheet', 'cash')
group by g.org_id, 1, 2, 3, 4, 5;

create or replace view gold.cash_balance_monthly with (security_invoker = true) as
with a as (
  select org_id, account_id, number, name, account_class, appfolio_type
  from silver.accounts where number in ('1150', '1160', '1170', '2101', '6124')
), m as (
  select distinct org_id, month from silver.gl_lines
), p as (
  select org_id, property_id from silver.properties
), net as (
  select g.org_id, g.month, g.property_id, a.number,
         sum(case when a.appfolio_type in ('Cash', 'Asset') then g.debit - g.credit else g.credit - g.debit end) as amt
  from silver.gl_lines g join a on a.org_id = g.org_id and a.account_id = g.account_id
  group by 1, 2, 3, 4
)
select m.month, p.property_id, a.account_class,
       coalesce(sum(n.amt) over (partition by m.org_id, p.property_id, a.number order by m.month), 0) as balance,
       a.number, a.name,
       m.org_id
from m
join p on p.org_id = m.org_id
join a on a.org_id = m.org_id
left join net n on n.org_id = m.org_id and n.month = m.month and n.number = a.number and n.property_id = p.property_id;

create or replace view gold.occupancy_monthly with (security_invoker = true) as
with months as (
  select m::date as month_start,
         least((m + interval '1 month - 1 day')::date, current_date) as as_of
  from generate_series(date '2021-10-01', date_trunc('month', current_date), interval '1 month') m
)
select mo.month_start as month, u.property_id, u.property_name,
       count(*)::int as units,
       count(*) filter (where exists (
         select 1 from silver.occupancies o
         where o.org_id = u.org_id and o.unit_id = u.unit_id and o.move_in <= mo.as_of and (o.move_out is null or o.move_out > mo.as_of)
       ))::int as occupied_units,
       u.org_id
from months mo
join silver.units u on u.created_on <= mo.as_of
group by u.org_id, 1, 2, 3;

create or replace view gold.rent_ledger with (security_invoker = true) as
with l as (
  select t.*, -t.payments as paid,
    t.property_name || '|' || t.unit_name || '|' || t.occupancy_name as ledger_key,
    first_value(t.opening) over w as first_opening,
    coalesce(sum(t.charges) over (partition by t.org_id, t.property_id, t.unit_name, t.occupancy_name order by t.month
      rows between unbounded preceding and 1 preceding), 0) as charges_before,
    sum(-t.payments) over w as paid_through,
    sum(-t.payments) over (partition by t.org_id, t.property_id, t.unit_name, t.occupancy_name) as paid_total
  from silver.tenant_ledger_monthly t
  where t.account_number = '4100' and t.property_id is not null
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

create or replace view gold.rent_collection_monthly with (security_invoker = true) as
select month, property_id,
  sum(charges) as scheduled,
  sum(paid) as collected_in_month,
  sum(charge_paid_by_month_end) as collected_by_month_end,
  sum(charge_paid_to_date) as collected_to_date,
  sum(paid_to_prior_balance) as arrears_collected,
  sum(paid_to_current_charge) as paid_to_current,
  sum(prepaid_added) as prepaid_added,
  coalesce(sum(greatest(ending, 0)) filter (where is_active), 0) as arrears_current,
  coalesce(sum(greatest(ending, 0)) filter (where not is_active), 0) as balance_former_tenants,
  org_id
from gold.rent_ledger group by org_id, month, property_id;

create or replace view gold.job_bill_lines_source with (security_invoker = true) as
select 'wo:' || b.work_order_id as job_key, b.bill_line_id, b.org_id from silver.bills b
  join silver.work_orders w on w.org_id = b.org_id and w.work_order_id = b.work_order_id where w.unit_turn_id is null
union all
select 'turn:' || w.unit_turn_id, b.bill_line_id, b.org_id from silver.bills b
  join silver.work_orders w on w.org_id = b.org_id and w.work_order_id = b.work_order_id where w.unit_turn_id is not null
union all
select job_key, bill_line_id, org_id from silver.unlinked_job_bills;

create or replace view gold.jobs_source with (security_invoker = true) as
with u as materialized (select org_id, unit_id, unit_name from silver.units),
bills as materialized (select org_id, bill_line_id, property_id, payee_name, account_name, bill_date, paid, unpaid from silver.bills),
lines as (
  select l.org_id, l.job_key, count(*)::int bills,
         sum(coalesce(b.paid, 0) + coalesce(b.unpaid, 0)) total, sum(coalesce(b.unpaid, 0)) unpaid,
         min(b.bill_date) first_bill, max(b.bill_date) last_bill,
         string_agg(distinct b.payee_name, ', ') vendors, string_agg(distinct b.account_name, ', ') accounts,
         min(b.property_id) property_id
  from gold.job_bill_lines l join bills b on b.org_id = l.org_id and b.bill_line_id = l.bill_line_id
  group by 1, 2
),
base as (
  select t.org_id, 'turn:' || t.unit_turn_id as job_key, 'Unit turn' as kind, t.property_id, u.unit_name,
         'Turned ' || coalesce(u.unit_name, 'unit') as auto_title, t.move_out_date as from_date, coalesce(t.turn_end_date, l.last_bill) as to_date,
         t.days_to_complete as days, t.target_days, t.total_billed as reported_billed
  from silver.unit_turns t
  join lines l on l.org_id = t.org_id and l.job_key = 'turn:' || t.unit_turn_id
  left join u on u.org_id = t.org_id and u.unit_id = t.unit_id
  union all
  select w.org_id, 'wo:' || w.work_order_id, 'Work order', w.property_id, u.unit_name,
         coalesce(w.issue, w.work_order_type, 'Work order') || coalesce(' · ' || u.unit_name, ''), w.created_on, coalesce(w.completed_on, w.work_done_on, l.last_bill),
         null, null, null
  from silver.work_orders w
  join lines l on l.org_id = w.org_id and l.job_key = 'wo:' || w.work_order_id
  left join u on u.org_id = w.org_id and u.unit_id = w.unit_id
  where w.unit_turn_id is null
  union all
  select l.org_id, l.job_key, 'Suggested', l.property_id, null, l.accounts || ' · ' || l.vendors, l.first_bill, l.last_bill, null, null, null
  from lines l where l.job_key like 'sug:%'
)
select b.job_key, b.kind, b.property_id, b.unit_name, b.auto_title, b.from_date, b.to_date,
       l.bills, l.total, l.unpaid, l.vendors, l.accounts, b.days, b.target_days, b.reported_billed,
       b.org_id
from base b join lines l on l.org_id = b.org_id and l.job_key = b.job_key;

create or replace view gold.jobs_named with (security_invoker = true) as
select j.job_key, j.kind, j.property_id, p.property_name, j.unit_name,
       coalesce(n.name, j.auto_title) as title, n.name is not null as is_named,
       coalesce(n.job_type, case j.kind when 'Unit turn' then 'turn' else 'repair' end) as job_type,
       j.from_date, j.to_date, j.bills, j.total, j.unpaid, j.vendors, j.accounts, j.days, j.target_days, j.reported_billed,
       j.org_id
from gold.jobs j
left join silver.properties p on p.org_id = j.org_id and p.property_id = j.property_id
left join app.job_names n on n.org_id = j.org_id and n.job_key = j.job_key;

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
         bool_or(a.name ~* 'due to forte') as by_forte_card,
         bool_or(a.number = '6124' and g.credit > 0) as from_escrow,
         bool_or(a.number = '1150') as from_operating_cash
  from silver.gl_lines g join silver.accounts a on a.org_id = g.org_id and a.account_id = g.account_id
  where (g.org_id, g.txn_id) in (select org_id, txn_id from lines)
  group by 1, 2
)
select l.txn_id, l.txn_detail_id, l.property_id, l.post_date, to_char(date_trunc('month', l.post_date), 'YYYY-MM') as month,
       l.amount, l.txn_type, l.vendor, l.description, l.account_id, l.account_number, l.account_name, l.account_class, l.expense_group,
       coalesce(r.cost_type, 'Unclassified') as cost_type,
       case when p.by_forte_card then 'Forte card'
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

create or replace view gold.cost_line_jobs_source with (security_invoker = true) as
with payments as (
  select c.org_id, c.txn_detail_id, c.property_id, trim(c.account_number) as account_number, c.post_date as paid_on, c.amount,
         trim(d.reference) as reference,
         row_number() over (partition by c.org_id, c.property_id, trim(c.account_number), c.post_date, c.amount, trim(d.reference)
                            order by c.txn_detail_id) as n
  from gold.cost_lines c
  join silver.gl_detail d on d.org_id = c.org_id and d.txn_detail_id = c.txn_detail_id and d.account_id = c.account_id
  where nullif(trim(d.reference), '') is not null
),
bills as (
  select org_id, bill_line_id, property_id, account_number, payment_date as paid_on, paid as amount, check_number as reference,
         row_number() over (partition by org_id, property_id, account_number, payment_date, paid, check_number
                            order by bill_line_id) as n
  from silver.bills
  where check_number is not null
)
select p.txn_detail_id, b.bill_line_id, j.job_key, p.org_id
from payments p
join bills b using (org_id, property_id, account_number, paid_on, amount, reference, n)
join gold.job_bill_lines j on j.org_id = b.org_id and j.bill_line_id = b.bill_line_id;

create or replace view gold.cost_lines_tagged with (security_invoker = true) as
select c.txn_id, c.txn_detail_id, c.property_id, c.post_date, c.month, c.amount, c.txn_type, c.vendor, c.description,
       c.account_id, c.account_number, c.account_name, c.account_class, c.expense_group, c.cost_type, c.paid_via,
       j.job_key, j.title as job_title, j.job_type,
       c.org_id
from gold.cost_lines c
left join gold.cost_line_jobs l on l.org_id = c.org_id and l.txn_detail_id = c.txn_detail_id
left join gold.jobs_named j
  on j.org_id = c.org_id and j.job_key = l.job_key
 and (j.kind <> 'Suggested' or j.is_named
      or j.total >= (select s.value from app.settings s where s.org_id = c.org_id and s.key = 'job_suggest_min_total'));

-- ---------------------------------------------------------------- rebuild by org_id, and check for it

-- The source views carry org_id now, so a rebuild names the organization itself instead of relying on row-level
-- security alone. Same owner and settings as before.
create or replace function silver.rebuild(p_org uuid, p_from int default 0) returns void
language plpgsql security definer set search_path = '' set enable_nestloop = off as $$
declare
  t record;
  previous text := current_setting('app.org_id', true);
begin
  perform set_config('app.org_id', p_org::text, true);
  perform pg_advisory_xact_lock(hashtext('rebuild:' || p_org::text));
  for t in select name from silver.derived_tables where position >= p_from order by position loop
    execute format('delete from %s where org_id = $1', t.name) using p_org;
    execute format('insert into %1$s select s.* from %1$s_source s where s.org_id = $1', t.name) using p_org;
    execute format('analyze %s', t.name);
  end loop;
  perform set_config('app.org_id', coalesce(previous, ''), true);
end $$;

create or replace function app.tenancy_violations() returns table (object text, problem text) language sql stable set search_path = '' as $$
  select c.oid::regclass::text, v.problem
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  cross join lateral (values
    (c.relkind = 'v' and not coalesce(c.reloptions @> array['security_invoker=true'], false), 'view is not security_invoker'),
    (c.relkind = 'm', 'materialized views cannot be isolated'),
    (c.relkind in ('r', 'p') and not c.relrowsecurity, 'row-level security is off'),
    -- app's global tables (users, organizations, defaults) and the list of derived tables belong to no organization.
    (c.relkind in ('r', 'p', 'v') and n.nspname <> 'app' and c.oid <> 'silver.derived_tables'::regclass and not exists (
       select 1 from pg_catalog.pg_attribute a where a.attrelid = c.oid and a.attname = 'org_id' and not a.attisdropped
     ), 'no org_id column')
  ) as v(broken, problem)
  where n.nspname in ('bronze', 'silver', 'gold', 'app') and v.broken
$$;
