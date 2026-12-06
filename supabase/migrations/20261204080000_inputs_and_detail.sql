-- Things AppFolio cannot tell us (valuation, loan balance, prepayment dates) live in the Local layer, `app`.
-- They are entered by hand in the app and are never overwritten by an import.
create schema if not exists app;
revoke all on schema app from anon, authenticated;

create table app.property_inputs (
  property_id        bigint primary key,
  acquired_on        date,
  purchase_price     numeric,
  cap_rate           numeric,        -- percent, for this property; blank means the default range
  appraised_value    numeric,
  appraised_on       date,
  loan_balance       numeric,
  loan_balance_as_of date,
  loan_type          text,
  prepay_ends_on     date,           -- when the prepayment penalty or lockout ends
  prepay_terms       text,
  market_rate        numeric,        -- percent: what this loan could be refinanced at today
  notes              text,
  updated_at         timestamptz not null default now()
);

create table app.settings (
  key   text primary key,
  value numeric,
  note  text
);
-- Starting values come from published benchmarks (see src/lib/benchmarks.ts); change them in the app.
insert into app.settings (key, value, note) values
  ('cap_rate_low', 6.0, 'Chicago multifamily cap rate, low (Northmarq 2026)'),
  ('cap_rate_high', 6.8, 'Chicago multifamily cap rate, high (Matthews/CoStar 2026)'),
  ('target_ltv', 75, 'Typical agency small-loan LTV ceiling is 75-80%'),
  ('target_dscr', 1.25, 'Typical lender minimum DSCR'),
  ('market_rate', null, 'Current refinance rate to test against; blank until you enter one');

alter table app.property_inputs enable row level security;
alter table app.settings enable row level security;
revoke all on app.property_inputs, app.settings from anon, authenticated;

-- Address and type on each property (appended columns, so the view is replaced in place).
create or replace view silver.properties as
select silver.big(payload->>'property_id') as property_id,
       payload->>'property_name' as property_name,
       silver.big(payload->>'units')::int as unit_count,
       silver.money(payload->>'sqft') as sqft,
       nullif(payload->>'year_built', '')::int as year_built,
       silver.money(payload->>'management_fee_percent') as management_fee_percent,
       silver.big(payload->>'portfolio_id') as portfolio_id,
       payload->>'portfolio' as portfolio_name,
       payload->>'property_street' as street,
       payload->>'property_city' as city,
       payload->>'property_state' as state,
       payload->>'property_zip' as zip,
       payload->>'property_type' as property_type
from bronze.current_rows where report = 'property_directory';

-- Work orders: the issue category and the occupancy that asked for it.
create or replace view silver.work_orders as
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
       silver.big(payload->>'occupancy_id') as occupancy_id
from bronze.current_rows where report = 'work_order';
