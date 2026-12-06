-- AppFolio keeps each property's required reserve as a setting on the property, not as a ledger balance.
create or replace view silver.properties as
select silver.big(payload->>'property_id') as property_id,
       coalesce(nullif(payload->>'property_name', ''), nullif(payload->>'property_street', ''), nullif(payload->>'property_address', '')) as property_name,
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
       payload->>'property_type' as property_type,
       group_id as property_group_id,
       silver.money(payload->>'reserve') as reserve_required
from bronze.current_rows where report = 'property_directory';
