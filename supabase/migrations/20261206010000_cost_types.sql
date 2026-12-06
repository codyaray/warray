-- Cost types: what a cost was FOR, however it was paid (property tax, insurance, mortgage, a utility, a unit turn).
-- AppFolio's own layers are P&L category > account > vendor. This is a second, owner-defined layer on top, driven by
-- rules in app.cost_type_rules that the owner can change. The first rule that matches a line (lowest priority number)
-- sets its cost type; a line no rule matches is "Unclassified", so gaps are visible.

create table app.cost_type_rules (
  id          bigint generated always as identity primary key,
  priority    int not null default 100,
  match_field text not null check (match_field in ('account_number', 'account_name', 'account_class', 'expense_group', 'vendor', 'description')),
  pattern     text not null,                  -- case-insensitive regular expression
  cost_type   text not null,
  note        text,
  created_at  timestamptz not null default now()
);
alter table app.cost_type_rules enable row level security;
revoke all on app.cost_type_rules from anon, authenticated;

-- Generic starting rules from standard chart-of-accounts wording. Description rules come first so a tax or insurance
-- payment booked to some other account is still counted. Change or add rules in the app (/costs/rules).
insert into app.cost_type_rules (priority, match_field, pattern, cost_type, note) values
  (10, 'description',    '(real estate|property)[ -]?tax(es)?\b',               'Property tax',               'Wording in the transaction description'),
  (11, 'description',    '\binsurance\b',                                       'Insurance',                  'Wording in the transaction description'),
  (20, 'account_name',   'property tax|real estate tax',                        'Property tax',               null),
  (21, 'account_name',   'insurance',                                           'Insurance',                  null),
  (30, 'account_class',  '^debt_interest$',                                     'Mortgage interest',          null),
  (31, 'account_class',  '^debt_principal$',                                    'Mortgage principal',         null),
  (32, 'account_class',  '^mortgage_escrow$',                                   'Mortgage escrow deposit',    'The escrow share of a mortgage payment; held by the lender for tax and insurance'),
  (40, 'account_name',   '^water',                                              'Water',                      null),
  (41, 'account_name',   'electric(ity)?$|^electric$',                          'Electricity',                'Account named Electricity, not Electric Work'),
  (42, 'account_name',   '^gas$|natural gas',                                   'Gas',                        null),
  (43, 'account_name',   'garbage|recycling|trash',                             'Garbage & recycling',        null),
  (50, 'expense_group',  '^unit_turns$',                                        'Unit turn',                  null),
  (55, 'account_number', '^7',                                                  'Capital & improvements',     'Accounts numbered 7xxx; check these are really capital'),
  (56, 'account_name',   'capital|improvement',                                 'Capital & improvements',     null),
  (60, 'expense_group',  '^management_and_leasing$',                            'Management & leasing',       null),
  (61, 'expense_group',  '^professional_and_admin$',                            'Professional & admin',       null),
  (70, 'expense_group',  '^repairs_and_maintenance$',                           'Repairs & maintenance',      null),
  (80, 'account_class',  '^owner_distribution$',                                'Owner distributions',        'Not a cost of operating; shown apart'),
  (90, 'expense_group',  '^other_operating$',                                   'Other operating',            null);

-- One row per cost line (an expense, debt, escrow or distribution posting), with its cost type and how it was paid.
-- Materialized: the rules run over the whole ledger. Rebuilt by silver.refresh_all() and when the rules change.
create materialized view gold.cost_lines as
with lines as (
  select d.txn_id, d.txn_detail_id, d.property_id, d.post_date, d.net_debit as amount, d.txn_type,
         d.party_name as vendor, d.description,
         a.account_id, a.number as account_number, a.name as account_name, a.account_class, a.expense_group
  from silver.gl_detail d join silver.accounts a using (account_id)
  where a.account_class in ('operating_expense', 'debt_interest', 'debt_principal', 'mortgage_escrow', 'owner_distribution')
),
paid as (
  select g.txn_id,
         bool_or(a.name ~* 'due to forte') as by_forte_card,
         bool_or(a.number = '6124' and g.credit > 0) as from_escrow,
         bool_or(a.number = '1150') as from_operating_cash
  from silver.gl_lines g join silver.accounts a using (account_id)
  where g.txn_id in (select txn_id from lines) group by 1
)
select l.txn_id, l.txn_detail_id, l.property_id, l.post_date, to_char(date_trunc('month', l.post_date), 'YYYY-MM') as month,
       l.amount, l.txn_type, l.vendor, l.description, l.account_id, l.account_number, l.account_name, l.account_class, l.expense_group,
       coalesce(r.cost_type, 'Unclassified') as cost_type,
       case when p.by_forte_card then 'Forte card'
            when p.from_escrow then 'Escrow'
            when p.from_operating_cash then 'Operating cash'
            else 'Journal entry' end as paid_via
from lines l
left join paid p using (txn_id)
left join lateral (
  select r.cost_type from app.cost_type_rules r
  where r.pattern <> '' and case r.match_field
          when 'account_number' then l.account_number ~* r.pattern
          when 'account_name'   then l.account_name ~* r.pattern
          when 'account_class'  then l.account_class ~* r.pattern
          when 'expense_group'  then coalesce(l.expense_group, '') ~* r.pattern
          when 'vendor'         then coalesce(l.vendor, '') ~* r.pattern
          when 'description'    then coalesce(l.description, '') ~* r.pattern end
  order by r.priority, r.id limit 1
) r on true;
create index on gold.cost_lines (cost_type);
create index on gold.cost_lines (property_id, post_date);

create or replace function silver.refresh_all() returns void language plpgsql as $$
begin
  refresh materialized view silver.accounts;
  refresh materialized view silver.gl_lines;
  refresh materialized view silver.occupancies;
  refresh materialized view gold.job_bill_lines;
  refresh materialized view gold.jobs;
  refresh materialized view gold.cost_lines;
  analyze silver.accounts;
  analyze silver.gl_lines;
  analyze silver.occupancies;
  analyze gold.jobs;
  analyze gold.cost_lines;
end $$;
