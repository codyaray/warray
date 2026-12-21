import { describe, expect, it } from "vitest";
import { expiringByMonth, expiringWithin, MONTH_TO_MONTH, renewalState, renewalTotals, vsMarketPct, type ExpiringLease, type Renewal } from "@/lib/renewals";

const lease = (over: Partial<ExpiringLease> = {}): ExpiringLease => ({
  property_name: "1 Example St", unit_name: "unit-101", lease_expires: "2027-01-31", rent: 1000, market_rent: 1100, renewal_status: "Eligible", ...over,
});
const renewal = (over: Partial<Renewal> = {}): Renewal => ({
  property_name: "1 Example St", unit_name: "unit-101", renewed_on: "2026-11-01", starts_later: false,
  rent_before: 1000, rent_after: 1050, uplift: 50, uplift_pct: 5, annual_value_added: 600, ...over,
});

describe("expiringByMonth", () => {
  it("counts leases, eligible ones and rent per month, soonest first", () => {
    expect(expiringByMonth([
      lease({ lease_expires: "2027-02-28", rent: 500, market_rent: 600 }),
      lease({ lease_expires: "2027-01-31" }),
      lease({ lease_expires: "2027-01-15", renewal_status: "Not Eligible", rent: 200, market_rent: null }),
    ])).toEqual([
      { month: "2027-01", leases: 2, eligible: 1, rent: 1200, market_rent: 1100 },
      { month: "2027-02", leases: 1, eligible: 1, rent: 500, market_rent: 600 },
    ]);
  });

  it("puts month-to-month leases last, whatever the order they come in", () => {
    const rows = expiringByMonth([lease({ lease_expires: null, rent: null }), lease({ lease_expires: "2027-03-31" }), lease({ lease_expires: null })]);
    expect(rows.map((r) => r.month)).toEqual(["2027-03", MONTH_TO_MONTH]);
    expect(rows[1]).toMatchObject({ leases: 2, rent: 1000 });
  });

  it("is empty with no leases", () => {
    expect(expiringByMonth([])).toEqual([]);
  });
});

describe("expiringWithin", () => {
  const today = new Date("2026-12-21T15:00:00Z");
  it("keeps leases ending from today to the last day, and drops month-to-month and past ones", () => {
    const rows = [
      lease({ lease_expires: "2026-12-20" }), lease({ lease_expires: "2026-12-21" }), lease({ lease_expires: "2027-03-21" }),
      lease({ lease_expires: "2027-03-22" }), lease({ lease_expires: null }),
    ];
    expect(expiringWithin(rows, 90, today).map((l) => l.lease_expires)).toEqual(["2026-12-21", "2027-03-21"]);
  });
});

describe("renewalTotals", () => {
  it("adds the value of renewals with a known old rent and weights the average by rent", () => {
    const t = renewalTotals([
      renewal(),
      renewal({ rent_before: 2000, rent_after: 2100, uplift: 100, uplift_pct: 5, annual_value_added: 1200 }),
      renewal({ rent_before: null, rent_after: 900, uplift: null, uplift_pct: null, annual_value_added: null }),
    ]);
    expect(t).toEqual({ renewed: 3, signedLater: 0, measured: 2, annualValueAdded: 1800, avgUpliftPct: 5 });
  });

  it("does not count a renewal that starts later, and has no average with nothing measured", () => {
    const t = renewalTotals([renewal({ starts_later: true, rent_after: null, uplift: null, uplift_pct: null, annual_value_added: null })]);
    expect(t).toEqual({ renewed: 0, signedLater: 1, measured: 0, annualValueAdded: 0, avgUpliftPct: null });
  });

  it("counts a rent cut as negative value", () => {
    const t = renewalTotals([renewal({ rent_before: 1000, rent_after: 950, uplift: -50, uplift_pct: -5, annual_value_added: -600 })]);
    expect(t.annualValueAdded).toBe(-600);
    expect(t.avgUpliftPct).toBe(-5);
  });
});

describe("renewalState", () => {
  it.each<[Pick<Renewal, "starts_later" | "rent_before">, string]>([
    [{ starts_later: true, rent_before: 1000 }, "Signed, starts later"],
    [{ starts_later: false, rent_before: null }, "Renewed, old rent unknown"],
    [{ starts_later: false, rent_before: 1000 }, "Renewed"],
  ])("%o is %s", (r, expected) => {
    expect(renewalState(r)).toBe(expected);
  });
});

describe("vsMarketPct", () => {
  it("is the percentage under or over market, to one decimal", () => {
    expect(vsMarketPct(900, 1000)).toBe(-10);
    expect(vsMarketPct(1050, 1000)).toBe(5);
  });
  it("is null without both rents", () => {
    expect(vsMarketPct(null, 1000)).toBeNull();
    expect(vsMarketPct(900, null)).toBeNull();
    expect(vsMarketPct(0, 1000)).toBeNull();
  });
});
