-- Silver (typed, source-independent entities) and Gold (metrics) as plain views over Bronze.
-- Exploration stage: views, not tables, so a change to a definition is instant and nothing is stale.
-- The app reads these with the table owner; nothing here is granted to anon or authenticated.

create schema if not exists silver;
create schema if not exists gold;
revoke all on schema silver, gold from anon, authenticated;

-- The rows AppFolio reported in the most recent successful run of each (report, scope).
-- A row that disappeared from the source stops appearing here but stays in the history.
create view bronze.current_rows as
select r.report, r.scope, r.payload, r.first_seen_at, r.last_seen_at
from bronze.appfolio_report_rows r
join (
  select report, scope, max(id) as run_id from bronze.sync_runs where status = 'ok' group by report, scope
) l on l.report = r.report and l.scope = r.scope and r.last_seen_run_id = l.run_id;

-- Parsing helpers. AppFolio sends money as two-decimal strings and dates as ISO strings.
create function silver.money(t text) returns numeric language sql immutable as
$$ select nullif(replace(t, ',', ''), '')::numeric $$;
create function silver.dt(t text) returns date language sql immutable as
$$ select nullif(left(t, 10), '')::date $$;
create function silver.big(t text) returns bigint language sql immutable as
$$ select nullif(t, '')::bigint $$;

-- ---------------------------------------------------------------- Silver

create view silver.accounts as
with a as (
  select silver.big(payload->>'gl_account_id') as account_id,
         payload->>'number' as number,
         trim(payload->>'account_name') as name,
         payload->>'account_type' as appfolio_type,
         case when payload->>'number' ~ '^[0-9]+' then substring(payload->>'number' from '^[0-9]+')::int end as num
  from bronze.current_rows where report = 'chart_of_accounts'
)
select account_id, number, name, appfolio_type,
  -- Our own classes. AppFolio types a few debt accounts as Liability, so debt is classed by number.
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
  end as expense_group
from a;

create view silver.gl_lines as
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
       payload->>'type' as txn_type
from bronze.current_rows where report = 'general_ledger';

create view silver.properties as
select silver.big(payload->>'property_id') as property_id,
       payload->>'property_name' as property_name,
       silver.big(payload->>'units')::int as unit_count,
       silver.money(payload->>'sqft') as sqft,
       nullif(payload->>'year_built', '')::int as year_built,
       silver.money(payload->>'management_fee_percent') as management_fee_percent
from bronze.current_rows where report = 'property_directory';

create view silver.units as
select u.unit_id, u.property_id, u.property_name, u.unit_name,
       u.market_rent, u.advertised_rent, u.bedrooms, u.sqft, u.created_on, u.rent_ready,
       r.status as rent_roll_status,
       coalesce(r.status !~ '^Vacant', false) as is_occupied,
       r.occupancy_id, r.rent, r.lease_from, r.lease_to, r.move_in, r.last_move_out, r.past_due,
       r.last_rent_increase, r.next_rent_increase
from (
  select silver.big(payload->>'unit_id') as unit_id, silver.big(payload->>'property_id') as property_id,
         payload->>'property_name' as property_name, payload->>'unit_name' as unit_name,
         silver.money(payload->>'market_rent') as market_rent, silver.money(payload->>'advertised_rent') as advertised_rent,
         nullif(payload->>'bedrooms', '')::numeric as bedrooms, nullif(payload->>'sqft', '')::numeric as sqft,
         silver.dt(payload->>'created_on') as created_on, (payload->>'rent_ready') = 'Yes' as rent_ready
  from bronze.current_rows where report = 'unit_directory'
) u
left join (
  select silver.big(payload->>'unit_id') as unit_id, payload->>'status' as status,
         silver.big(payload->>'occupancy_id') as occupancy_id, silver.money(payload->>'rent') as rent,
         silver.dt(payload->>'lease_from') as lease_from, silver.dt(payload->>'lease_to') as lease_to,
         silver.dt(payload->>'move_in') as move_in, silver.dt(payload->>'last_move_out') as last_move_out,
         silver.money(payload->>'past_due') as past_due,
         silver.dt(payload->>'last_rent_increase') as last_rent_increase, silver.dt(payload->>'next_rent_increase') as next_rent_increase
  from bronze.current_rows where report = 'rent_roll'
) r using (unit_id);

-- One row per occupancy (a lease group). Roommates share an occupancy; it ends when all have left.
-- Contains no names, contact details or notes.
create view silver.occupancies as
select silver.big(payload->>'occupancy_id') as occupancy_id,
       silver.big(payload->>'unit_id') as unit_id,
       silver.big(payload->>'property_id') as property_id,
       min(silver.dt(payload->>'move_in')) as move_in,
       case when count(*) filter (where nullif(payload->>'move_out', '') is null) > 0 then null
            else max(silver.dt(payload->>'move_out')) end as move_out,
       min(silver.dt(payload->>'lease_from')) as lease_from,
       max(silver.dt(payload->>'lease_to')) as lease_to,
       max(silver.money(payload->>'rent')) as rent,
       max(silver.dt(payload->>'last_lease_renewal')) as last_lease_renewal
from bronze.current_rows where report = 'tenant_directory'
group by 1, 2, 3;

create view silver.work_orders as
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
       silver.big(payload->>'unit_turn_id') as unit_turn_id
from bronze.current_rows where report = 'work_order';

create view silver.unit_turns as
select nullif(payload->>'unit_turn_id', '')::bigint as unit_turn_id,
       silver.big(payload->>'unit_id') as unit_id,
       silver.big(payload->>'property_id') as property_id,
       silver.dt(payload->>'move_out_date') as move_out_date,
       silver.dt(payload->>'turn_end_date') as turn_end_date,
       silver.dt(payload->>'expected_move_in_date') as expected_move_in_date,
       nullif(payload->>'total_days_to_complete', '')::numeric as days_to_complete,
       nullif(payload->>'target_days_to_complete', '')::numeric as target_days,
       silver.money(payload->>'total_billed') as total_billed
from bronze.current_rows where report = 'unit_turn_detail';

create view silver.bills as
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
       silver.big(payload->>'work_order_id') as work_order_id
from bronze.current_rows where report = 'bill_detail';

create view silver.leads as
select silver.big(payload->>'guest_card_id') as lead_id,
       silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       left(payload->>'received', 10)::date as received_on,
       coalesce(nullif(payload->>'source', ''), 'No Source Recorded') as source,
       payload->>'status' as status,
       payload->>'lead_type' as lead_type
from bronze.current_rows where report = 'guest_cards';

create view silver.applications as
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
       coalesce(nullif(payload->>'lead_source', ''), 'No Source Recorded') as source
from bronze.current_rows where report = 'rental_applications';

create view silver.loans as
select silver.big(payload->>'loan_id') as loan_id,
       silver.big(payload->>'property_id') as property_id,
       payload->>'vendor' as lender,
       silver.money(payload->>'interest_rate') as interest_rate,
       silver.dt(payload->>'maturity_date') as maturity_date
from bronze.current_rows where report = 'loans';

-- The newest as-of snapshot of receivables.
create view silver.receivables as
select silver.big(payload->>'property_id') as property_id,
       silver.big(payload->>'unit_id') as unit_id,
       silver.big(payload->>'occupancy_id') as occupancy_id,
       payload->>'tenant_status' as tenant_status,
       silver.dt(payload->>'posting_date') as posting_date,
       silver.money(payload->>'amount_receivable') as amount_receivable,
       silver.money(payload->>'0_to30') as d0_30,
       silver.money(payload->>'30_to60') as d30_60,
       silver.money(payload->>'60_to90') as d60_90,
       silver.money(payload->>'90_plus') as d90_plus
from bronze.current_rows
where report = 'aged_receivables_detail'
  and scope = (select max(scope) from bronze.current_rows where report = 'aged_receivables_detail');

-- AppFolio's own monthly budget-versus-actual totals (portfolio level).
create view silver.budget_monthly as
select scope || '-01' as month_start,
       trim(payload->>'account_name') as line,
       silver.money(payload->>'mtd_actual') as actual,
       silver.money(payload->>'mtd_budget') as budget,
       silver.money(payload->>'ytd_actual') as ytd_actual,
       silver.money(payload->>'ytd_budget') as ytd_budget
from bronze.current_rows
where report = 'annual_budget_comparative'
  and trim(payload->>'account_name') in ('Total Operating Income', 'Total Operating Expense');

-- ---------------------------------------------------------------- Gold

-- Month-end physical occupancy by property, from occupancy history (not today's rent roll).
create view gold.occupancy_monthly as
with months as (
  select m::date as month_start,
         least((m + interval '1 month - 1 day')::date, current_date) as as_of
  from generate_series(date '2021-10-01', date_trunc('month', current_date), interval '1 month') m
)
select mo.month_start as month, u.property_id, u.property_name,
       count(*)::int as units,
       count(*) filter (where exists (
         select 1 from silver.occupancies o
         where o.unit_id = u.unit_id and o.move_in <= mo.as_of and (o.move_out is null or o.move_out > mo.as_of)
       ))::int as occupied_units
from months mo
join silver.units u on u.created_on <= mo.as_of
group by 1, 2, 3;

-- Cash-basis profit and loss lines by month and property, in positive "natural" amounts:
-- income = credit - debit; everything else = debit - credit.
create view gold.pnl_monthly as
select g.month, g.property_id, a.account_class, a.expense_group, a.name as account_name,
       sum(case when a.account_class in ('rent_income', 'other_income', 'owner_contribution')
                then g.credit - g.debit else g.debit - g.credit end) as amount
from silver.gl_lines g
join silver.accounts a using (account_id)
where a.account_class not in ('balance_sheet', 'cash')
group by 1, 2, 3, 4, 5;

-- Month-end balances of the cash accounts and of held security deposits (liability 2101).
create view gold.cash_balance_monthly as
select m.month, a.account_class,
       (select coalesce(sum(case when a2.account_class = 'cash' then g.debit - g.credit else g.credit - g.debit end), 0)
        from silver.gl_lines g join silver.accounts a2 using (account_id)
        where a2.number = a.number and g.month <= m.month) as balance,
       a.number, a.name
from (select distinct month from silver.gl_lines) m
cross join (select distinct account_class, number, name from silver.accounts
            where number in ('1150', '1160', '1170', '2101')) a;
