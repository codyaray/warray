import { describe, expect, it, vi } from "vitest";
import { addOnsByType, rentRollUnits, rollUp, totalOf, unpricedAddOns, type AddOnGroup, type RentRollUnit } from "@/lib/metrics/rent-roll";

const sq = vi.hoisted(() => vi.fn(async (..._args: unknown[]): Promise<unknown[]> => []));
vi.mock("@/lib/scope", () => ({ sq, inScope: () => "true" }));

const unit = (o: Partial<RentRollUnit>): RentRollUnit => ({ property_id: 1, property_name: "1 Example St", unit_name: "unit-101", status: "Current", is_occupied: true, current_rent: 1000, market_rent: 1200, ...o });
const addOn = (o: Partial<AddOnGroup>): AddOnGroup => ({ property_id: 1, property_name: "1 Example St", item_type: "Parking", rented: 2, priced: 2, monthly: 200, ...o });

describe("rollUp", () => {
  it("counts a vacant unit at its market rent only, and adds add-ons on top", () => {
    const rows = rollUp([unit({}), unit({ unit_name: "unit-102", is_occupied: false, status: "Vacant-Unrented", current_rent: 0, market_rent: 1500 })], [addOn({})]);
    expect(rows).toEqual([{ property_id: 1, property_name: "1 Example St", units: 2, vacant: 1, current_rent: 1000, market_rent: 2700, addons: 200, contractual: 1200, market_equivalent: 2900 }]);
  });

  it("sorts by building, includes buildings with only add-ons, and totals them", () => {
    const rows = rollUp([unit({ property_id: 2, property_name: "2 Sample Ave" }), unit({})], [addOn({ property_id: 3, property_name: "0 Demo Rd", monthly: 50 })]);
    expect(rows.map((r) => r.property_name)).toEqual(["0 Demo Rd", "1 Example St", "2 Sample Ave"]);
    expect(rows[0]).toMatchObject({ units: 0, current_rent: 0, contractual: 50 });
    expect(totalOf(rows)).toMatchObject({ property_name: "Total", units: 2, current_rent: 2000, market_rent: 2400, addons: 50, contractual: 2050, market_equivalent: 2450 });
  });

  it("is all zeros with nothing in scope", () => {
    expect(rollUp([], [])).toEqual([]);
    expect(totalOf([])).toMatchObject({ units: 0, contractual: 0 });
  });
});

describe("queries", () => {
  it("pass the scope ids and read the silver tables", async () => {
    await rentRollUnits([1]); await addOnsByType([1]); await unpricedAddOns(null);
    const sqls = sq.mock.calls.map((c) => String(c[0]));
    expect(sqls[0]).toContain("silver.units");
    expect(sqls[0]).toContain("case when u.is_occupied");
    expect(sqls[1]).toContain("where is_rented");
    expect(sqls[2]).toContain("coalesce(monthly_amount, 0) <= 0");
    expect(sq.mock.calls.map((c) => c[1])).toEqual([[1], [1], null]);
  });
});
