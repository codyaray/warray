import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accountantData } from "@/lib/metrics/accountant";
import { chartOfAccounts } from "@/lib/metrics/accounts";
import { cashByProperty, cashMovements, cashSeries, escrowHistory } from "@/lib/metrics/cashflow";
import { costDetail, costSummary } from "@/lib/metrics/costs";
import { parkingIncome } from "@/lib/metrics/parking";
import { portfolioData } from "@/lib/metrics/portfolio";

const sql = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/db", () => ({ query: async (text: string) => (sql.push(text), []) }));

beforeEach(() => void (sql.length = 0));

const period = { from: "2000-01-01", to: "2001-01-01" };

describe("metric queries find accounts by their mapped role", () => {
  it.each([
    ["cash by property", () => cashByProperty(null), ["operating_cash", "reserve_cash", "escrow", "deposit_cash", "deposit_liability"]],
    ["cash by month", () => cashSeries(null), ["operating_cash", "reserve_cash", "escrow"]],
    ["cash movements", () => cashMovements(null, period), ["operating_cash", "card_payable", "capital_asset", "capital_other"]],
    ["escrow history", () => escrowHistory(null), ["escrow"]],
    ["the accountant dashboard", () => accountantData(null), ["operating_cash", "reserve_cash", "deposit_cash", "deposit_liability"]],
    ["the portfolio", () => portfolioData(null), ["capital_asset", "loan"]],
    ["parking income", () => parkingIncome(null), ["parking_income"]],
    ["cost summary", () => costSummary(null, period), ["Management company card"]],
    ["cost detail", () => costDetail("Water", null, period, { opexOnly: false, jobType: null }), ["Management company card"]],
  ])("%s", async (_, run, roles) => {
    await run();
    for (const role of roles) expect(sql.join("\n")).toContain(`'${role}'`);
  });

  it("lists the chart with its mapping, per organization", async () => {
    await chartOfAccounts();
    expect(sql[0]).toContain("m.org_id = a.org_id and m.account_number = a.number");
  });
});

// An account number written into the app is one customer's numbering: another's figures would be wrong, silently.
describe("no account numbers in the source", () => {
  const src = path.resolve(import.meta.dirname, "../../src");
  const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  it.each(files)("%s", (f) => {
    expect(readFileSync(path.join(src, f), "utf8")).not.toMatch(/\bnumber\s*(=|<>|in|~)\s*\(?\s*'\^?\d|\baccount \(?\d{4}\)?/i);
  });
});
