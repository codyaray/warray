-- Ledger lines with the text that says what each one is: how it was booked (bill, check, journal entry),
-- who it was paid to, and the description and remarks. A plain view: it is read only for one account, building
-- and period at a time, so it does not need to be materialized.
create view silver.gl_detail as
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
       payload->>'reference' as reference
from bronze.current_rows where report = 'general_ledger';
