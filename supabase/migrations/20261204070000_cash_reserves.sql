-- Cash, reserves, deposits and lender escrow by property and month-end.
-- 1150 operating cash, 1160 security-deposit cash, 1170 reserves cash, 2101 deposits held (liability),
-- 6124 mortgage escrow (an asset: money the lender holds for tax and insurance).
-- Assets and cash are debit - credit; liabilities are credit - debit.
create or replace view gold.cash_balance_monthly as
with a as (
  select account_id, number, name, account_class, appfolio_type
  from silver.accounts where number in ('1150', '1160', '1170', '2101', '6124')
), m as (
  select distinct month from silver.gl_lines
), p as (
  select property_id from silver.properties
), net as (
  select g.month, g.property_id, a.number,
         sum(case when a.appfolio_type in ('Cash', 'Asset') then g.debit - g.credit else g.credit - g.debit end) as amt
  from silver.gl_lines g join a using (account_id)
  group by 1, 2, 3
)
select m.month, p.property_id, a.account_class,
       coalesce(sum(n.amt) over (partition by p.property_id, a.number order by m.month), 0) as balance,
       a.number, a.name
from m cross join p cross join a
left join net n on n.month = m.month and n.number = a.number and n.property_id = p.property_id;
