-- Rentable items: parking spots, garages, storage and other add-ons AppFolio rents separately from the unit.
create or replace view silver.rentable_items as
select p.property_id, p.property_name,
       payload->>'rentable_item_name' as item_name,
       payload->>'type' as item_type,
       payload->>'description' as description,
       silver.money(payload->>'amount') as monthly_amount,
       payload->>'available' as availability,
       silver.big(payload->>'occupancy_id') as occupancy_id,
       silver.big(payload->>'unit_id') as unit_id,
       payload->>'unit' as unit_name,
       silver.dt(payload->>'start_date') as start_date,
       silver.dt(payload->>'end_date') as end_date,
       payload->>'gl_account' as gl_account,
       (nullif(payload->>'occupancy_id', '') is not null) as is_rented
from bronze.current_rows r
join silver.properties p on p.property_id = silver.big(r.payload->>'property_id')
where r.report = 'rentable_items';
