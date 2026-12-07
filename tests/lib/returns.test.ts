import { describe, expect, it } from "vitest";
import type { PropertyView } from "@/lib/metrics/portfolio";
import { actualLadder, annualDepreciation, position, returnOn } from "@/lib/returns";

const building = (over: Partial<PropertyView>): PropertyView => ({
  property_id: 1, name: "Example Court", entity: "Example LLC", lender: "Example Bank", rate: 5, loan_balance: 600_000,
  value_mid: 1_000_000, noi_t12: 80_000, stab_noi: 90_000, interest_t12: 30_000, principal_t12: 10_000, dist_t12: 20_000,
  contributions: 200_000, distributions: 50_000, cash_invested: null, purchase_price: 550_000, annual_depreciation: null, units: 10, occupied: 10,
  debt_service: 40_000, value_low: 0, value_high: 0, value_basis: "", prepay_ends_on: null, market_rate: null, maturity: null,
  ...over,
} as PropertyView);

const assumptions = { appreciation_rate: 3, land_share: 50, tax_rate: 30 };

describe("return ladder", () => {
  it("adds one source of return on each step, over equity and over cash invested", () => {
    const steps = actualLadder(position([building({})], null, assumptions));
    // cash 40,000; +10,000 paydown; +30,000 appreciation; +3,000 tax (550,000 x 50% / 27.5 = 10,000 at 30%)
    expect(steps.map((s) => s.amount)).toEqual([40_000, 50_000, 80_000, 83_000]);
    expect(steps.map((s) => s.onEquity)).toEqual([10, 12.5, 20, 20.75]);
    expect(steps[0].onInvested).toBe(20);
  });

  it("leaves a step and everything after it blank when an input is missing", () => {
    const steps = actualLadder(position([building({})], null, { ...assumptions, appreciation_rate: null }));
    expect(steps.map((s) => s.amount)).toEqual([40_000, 50_000, null, null]);
  });

  it("does not total tax savings over only the buildings that have a price", () => {
    const two = [building({}), building({ property_id: 2, entity: "Other LLC", purchase_price: null })];
    expect(position(two, null, assumptions).taxSavings).toBeNull();
  });
});

describe("position", () => {
  it("prefers entered depreciation and cash invested", () => {
    const b = building({ annual_depreciation: 25_000, cash_invested: 400_000 });
    expect(annualDepreciation(b, assumptions)).toBe(25_000);
    expect(position([b], null, assumptions).invested).toBe(400_000);
  });

  it("counts no debt for a building with no loan", () => {
    const b = building({ lender: null, loan_balance: null, interest_t12: 0, principal_t12: 0 });
    expect(position([b], null, assumptions).equity).toBe(1_000_000);
  });

  it("splits a shared loan by interest paid, even when the loan record is outside the selection", () => {
    const pair = [building({ interest_t12: 30_000 }), building({ property_id: 2, lender: null, loan_balance: null, interest_t12: 10_000 })];
    expect(position(pair, [2], assumptions).debt).toBe(150_000);
    expect(position(pair, [1], assumptions).debt).toBe(450_000);
  });

  it("gives no equity or return for part of a shared loan paid from one building", () => {
    const pair = [building({}), building({ property_id: 2, lender: null, loan_balance: null, interest_t12: 0, principal_t12: 0 })];
    const part = position(pair, [2], assumptions);
    expect([part.debt, part.equity, part.invested]).toEqual([null, null, null]);
    expect(part.problem).toMatch(/shared/);
    expect(position(pair, [1, 2], assumptions).equity).toBe(1_400_000);
  });

  it("gives no equity when a building has no value estimate", () => {
    expect(position([building({ value_mid: 0 })], null, assumptions).equity).toBeNull();
  });

  it("has no return on zero or negative equity", () => {
    expect(returnOn(100, 0)).toBeNull();
    expect(returnOn(100, -5)).toBeNull();
  });
});
