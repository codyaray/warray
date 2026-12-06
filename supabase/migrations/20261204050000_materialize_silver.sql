-- The two heaviest Silver tables become materialized views: every metric joins them, and as plain
-- views over the raw rows each join re-parsed the JSON (5 to 9 seconds). Refresh after each import
-- with: select silver.refresh_all();

drop view gold.pnl_monthly;
drop view gold.cash_balance_monthly;
drop view silver.gl_lines;
drop view silver.accounts;

create materialized view silver.accounts as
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
create unique index accounts_pk on silver.accounts (account_id);

create materialized view silver.gl_lines as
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
create index gl_lines_account_idx on silver.gl_lines (account_id);
create index gl_lines_month_idx on silver.gl_lines (month);

create view gold.pnl_monthly as
select g.month, g.property_id, a.account_class, a.expense_group, a.name as account_name,
       sum(case when a.account_class in ('rent_income', 'other_income', 'owner_contribution')
                then g.credit - g.debit else g.debit - g.credit end) as amount
from silver.gl_lines g
join silver.accounts a using (account_id)
where a.account_class not in ('balance_sheet', 'cash')
group by 1, 2, 3, 4, 5;

create view gold.cash_balance_monthly as
with a as (
  select account_id, number, name, account_class from silver.accounts where number in ('1150', '1160', '1170', '2101')
), m as (
  select distinct month from silver.gl_lines
), net as (
  select g.month, a.number,
         sum(case when a.account_class = 'cash' then g.debit - g.credit else g.credit - g.debit end) as amt
  from silver.gl_lines g join a using (account_id)
  group by 1, 2
)
select m.month, a.account_class,
       coalesce(sum(n.amt) over (partition by a.number order by m.month), 0) as balance,
       a.number, a.name
from m cross join a
left join net n on n.month = m.month and n.number = a.number;

create function silver.refresh_all() returns void language plpgsql as $$
begin
  refresh materialized view silver.accounts;
  refresh materialized view silver.gl_lines;
  analyze silver.accounts;
  analyze silver.gl_lines;
end $$;
