-- Inputs for returns on equity. All start blank: the pages say what is missing instead of guessing.
alter table app.property_inputs
  add column cash_invested       numeric,  -- owners' cash in; blank means contributions in the ledger
  add column annual_depreciation numeric;  -- from the tax return; blank means straight-line from the purchase price

insert into app.settings (key, value, note) values
  ('appreciation_rate', null, 'Assumed yearly appreciation, percent of value'),
  ('land_share', null, 'Land share of purchase price, percent (not depreciable)'),
  ('tax_rate', null, 'Owners'' marginal income tax rate, percent');
