-- Same output as before, computed with one pass and a running total instead of a subquery per cell.
create or replace view gold.cash_balance_monthly as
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
