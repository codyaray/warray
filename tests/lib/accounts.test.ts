import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ACCOUNT_ROLES, GROUP_LABELS, isAccountRole, isExpenseGroup, suggest, suggestionsFor, type ChartAccount } from "@/lib/accounts";

const s = (name: string, appfolio_type: string) => suggest({ name, appfolio_type });

describe("suggest", () => {
  it.each([
    ["Rent", "Income", "rent_income"],
    ["Rental Income", "Income", "rent_income"],
    ["Parking Rent", "Income", "parking_income"],
    ["Garage", "Other Income", "parking_income"],
    ["Operating Cash", "Cash", "operating_cash"],
    ["Security Deposit Bank", "Cash", "deposit_cash"],
    ["Replacement Reserves", "Cash", "reserve_cash"],
    ["Security Deposits Held", "Liability", "deposit_liability"],
    ["Due to Management Company", "Liability", "card_payable"],
    ["Mortgage Payable", "Liability", "loan"],
    ["Mortgage - Interest", "Liability", "interest"],
    ["Loan Principal", "Liability", "principal"],
    ["Mortgage - Escrow", "Asset", "escrow"],
    ["Interest on mortgage", "Expense", "interest"],
    ["Building Improvements", "Asset", "capital_asset"],
  ])("reads %s (%s) as %s", (name, type, role) => {
    expect(s(name, type)).toEqual({ role, group: null });
  });

  it.each([
    ["Late Fee", "Income"], ["Pet Rent", "Income"], ["Prepaid Rent", "Liability"], ["Undeposited Funds", "Cash"],
    ["Interest Income", "Income"], ["Accumulated Depreciation - Building", "Asset"], ["Landscaping Equipment", "Asset"],
  ])("makes no guess for %s (%s)", (name, type) => {
    expect(s(name, type)).toEqual({ role: null, group: null });
  });

  it.each([
    ["Water", "utilities"], ["Gas", "utilities"], ["Water Heater Repair", "repairs_and_maintenance"], ["Electrical Work", "repairs_and_maintenance"],
    ["Unit Turnover Cleaning", "unit_turns"], ["Property Insurance", "insurance_and_taxes"], ["Real Estate Tax", "insurance_and_taxes"],
    ["Management Fees", "management_and_leasing"], ["Legal Fees", "professional_and_admin"],
  ])("groups the expense %s under %s", (name, group) => {
    expect(s(name, "Expense")).toEqual({ role: null, group });
  });

  it("makes no guess for an expense it does not recognise", () => {
    expect(s("Miscellaneous", "Expense")).toEqual({ role: null, group: null });
  });

  it("only ever returns known roles and groups, whatever the chart says", () => {
    const type = fc.oneof(fc.constantFrom("Income", "Expense", "Cash", "Asset", "Liability", "Capital", "toString", "__proto__"), fc.string());
    fc.assert(fc.property(fc.option(fc.string()), fc.option(type), (name, appfolio_type) => {
      const { role, group } = suggest({ name, appfolio_type });
      expect(role === null || isAccountRole(role)).toBe(true);
      expect(group === null || isExpenseGroup(group)).toBe(true);
      expect(role !== null && group !== null).toBe(false);
    }));
  });
});

describe("what counts as a role or group", () => {
  it("accepts the listed ids only", () => {
    expect(Object.keys(ACCOUNT_ROLES).every(isAccountRole)).toBe(true);
    expect(Object.keys(GROUP_LABELS).every(isExpenseGroup)).toBe(true);
    for (const v of ["toString", "", null, 3]) {
      expect(isAccountRole(v)).toBe(false);
      expect(isExpenseGroup(v)).toBe(false);
    }
  });
});

describe("suggestionsFor", () => {
  const account = (number: string | null, name: string, appfolio_type: string, role: ChartAccount["role"] = null, expense_group: string | null = null) =>
    ({ number, name, appfolio_type, role, expense_group });

  it("skips accounts already mapped, accounts with no number, and roles another account holds", () => {
    const out = suggestionsFor([
      account("10", "Operating Cash", "Cash", "operating_cash"),
      account("11", "Operating Cash Two", "Cash"),
      account("20", "Reserves", "Cash"),
      account("30", "Water", "Expense", null, "other_operating"),
      account("31", "Gas", "Expense"),
      account(null, "Rent", "Income"),
    ]);
    expect(out.map((a) => [a.number, a.suggestion])).toEqual([
      ["20", { role: "reserve_cash", group: null }],
      ["31", { role: null, group: "utilities" }],
    ]);
  });
});
