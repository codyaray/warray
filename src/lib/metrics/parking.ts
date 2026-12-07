import { query } from "@/lib/db";
import { sq, inScope } from "@/lib/scope";

export type ItemGroup = { property_id: number; property_name: string; item_type: string; items: number; rented: number; priced: number; rented_monthly: number; vacant_asking: number };

/** Rentable items (parking spots, garages, storage) by building and type. */
export async function rentableByType(ids: number[] | null) {
  return sq<ItemGroup>(`
    select property_id, property_name, item_type, count(*)::int items, count(*) filter (where is_rented)::int rented,
           count(*) filter (where monthly_amount > 0)::int priced,
           coalesce(sum(monthly_amount) filter (where is_rented), 0)::float rented_monthly,
           coalesce(sum(monthly_amount) filter (where not is_rented), 0)::float vacant_asking
    from silver.rentable_items where ${inScope("property_id")} group by 1, 2, 3 order by 2, 3`, ids);
}

export type ItemRow = { property_name: string; item_name: string; item_type: string; monthly_amount: number; is_rented: boolean; unit_name: string | null; start_date: string | null; description: string | null };

export async function rentableItems(ids: number[] | null) {
  return sq<ItemRow>(`
    select property_name, item_name, item_type, coalesce(monthly_amount, 0)::float monthly_amount, is_rented, unit_name,
           to_char(start_date, 'YYYY-MM-DD') start_date, description
    from silver.rentable_items where ${inScope("property_id")} order by property_name, item_type, item_name`, ids);
}

/** Parking income posted to the ledger (the mapped parking income accounts), by month, over the last 24 months. */
export async function parkingIncome(ids: number[] | null) {
  return sq<Record<string, string | number | null>>(`
    select to_char(g.month, 'YYYY-MM') as month, sum(g.credit - g.debit)::float as income
    from silver.gl_lines g join silver.accounts a using (account_id)
    join app.account_mapping m on m.org_id = a.org_id and m.account_number = a.number
    where m.role = 'parking_income' and ${inScope("g.property_id")} and g.month >= date_trunc('month', current_date) - interval '24 months'
    group by g.month order by g.month`, ids);
}

/** Garage and parking spaces that AppFolio holds as units, because someone outside the building rents them. */
export async function parkingUnits(ids: number[] | null) {
  return query<{ property_name: string; unit_name: string; is_occupied: boolean; rent: number | null; market_rent: number | null }>(`
    select p.property_name, u.unit_name, u.is_occupied, u.rent::float rent, u.market_rent::float market_rent
    from silver.units u join silver.properties p using (property_id)
    where u.unit_name ~* '(garage|parking|storage)' and ($1::bigint[] is null or u.property_id = any($1::bigint[]))
    order by p.property_name, u.unit_name`, [ids]);
}
