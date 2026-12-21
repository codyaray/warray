import { sq, inScope } from "@/lib/scope";

// Contractual recurring revenue: rent on every unit (vacant ones at zero, with their market rent beside it)
// plus rented add-ons (parking, garages, storage). Defined in docs/METRICS.md.

export type RentRollUnit = { property_id: number; property_name: string; unit_name: string; status: string; is_occupied: boolean; current_rent: number; market_rent: number };
export type AddOnGroup = { property_id: number; property_name: string; item_type: string; rented: number; priced: number; monthly: number };
export type UnpricedAddOn = { property_name: string; item_name: string; item_type: string; unit_name: string | null };

/** Every unit, vacant included. A vacant unit has no current rent, whatever the rent roll holds. */
export async function rentRollUnits(ids: number[] | null) {
  return sq<RentRollUnit>(`
    select u.property_id, u.property_name, u.unit_name, coalesce(u.rent_roll_status, '') status, coalesce(u.is_occupied, false) is_occupied,
           case when u.is_occupied then coalesce(u.rent, 0) else 0 end::float current_rent, coalesce(u.market_rent, 0)::float market_rent
    from silver.units u where ${inScope("u.property_id")} order by u.property_name, u.unit_name`, ids);
}

/** Rented add-ons by building and type. Unpriced ones (no amount, or $0) are counted but add nothing. */
export async function addOnsByType(ids: number[] | null) {
  return sq<AddOnGroup>(`
    select property_id, property_name, item_type, count(*)::int rented, count(*) filter (where monthly_amount > 0)::int priced,
           coalesce(sum(monthly_amount), 0)::float monthly
    from silver.rentable_items where is_rented and ${inScope("property_id")} group by 1, 2, 3 order by 2, 3`, ids);
}

/** Rented add-ons with no price, for the owner to check in AppFolio. */
export async function unpricedAddOns(ids: number[] | null) {
  return sq<UnpricedAddOn>(`
    select property_name, item_name, item_type, unit_name from silver.rentable_items
    where is_rented and coalesce(monthly_amount, 0) <= 0 and ${inScope("property_id")} order by property_name, item_type, item_name`, ids);
}

export type PropertyRollUp = {
  property_id: number; property_name: string; units: number; vacant: number;
  current_rent: number; market_rent: number; addons: number; contractual: number; market_equivalent: number;
};

const blank = (id: number, name: string): PropertyRollUp => ({ property_id: id, property_name: name, units: 0, vacant: 0, current_rent: 0, market_rent: 0, addons: 0, contractual: 0, market_equivalent: 0 });

/**
 * Per-property subtotals, sorted by name. Current rent is rent in place; market rent is every unit at market;
 * contractual = current rent + rented add-ons; the market equivalent = every unit at market + the same add-ons.
 */
export function rollUp(units: RentRollUnit[], addOns: AddOnGroup[]): PropertyRollUp[] {
  const by = new Map<number, PropertyRollUp>();
  const row = (id: number, name: string) => { let r = by.get(id); if (!r) by.set(id, (r = blank(id, name))); return r; };
  for (const u of units) {
    const r = row(u.property_id, u.property_name);
    r.units += 1; r.vacant += u.is_occupied ? 0 : 1; r.current_rent += u.current_rent; r.market_rent += u.market_rent;
  }
  for (const a of addOns) row(a.property_id, a.property_name).addons += a.monthly;
  const rows = [...by.values()];
  for (const r of rows) { r.contractual = r.current_rent + r.addons; r.market_equivalent = r.market_rent + r.addons; }
  return rows.sort((a, b) => a.property_name.localeCompare(b.property_name));
}

/** Sum of the subtotals (the grand-total line). */
export function totalOf(rows: PropertyRollUp[]): PropertyRollUp {
  const t = blank(0, "Total");
  for (const r of rows) for (const k of ["units", "vacant", "current_rent", "market_rent", "addons", "contractual", "market_equivalent"] as const) t[k] += r[k];
  return t;
}
