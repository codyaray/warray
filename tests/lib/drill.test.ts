import { beforeEach, describe, expect, it, vi } from "vitest";
import { AP_BUCKETS, AR_BUCKETS, byBuilding, DRILLS, monthRange, validX, type DrillColumn } from "@/lib/metrics/drill";

const query = vi.hoisted(() => vi.fn(async (_sql: string, _params?: unknown[]) => [] as Record<string, unknown>[]));
const cashMovements = vi.hoisted(() => vi.fn(async () => ({ big: [{ property_name: "1 Example St", amount: -100 }] })));
vi.mock("@/lib/db", () => ({ query }));
vi.mock("@/lib/metrics/cashflow", () => ({ cashMovements }));

beforeEach(() => query.mockClear());

const sample = (name: string) => {
  const x = DRILLS[name].x;
  return x === "month" ? "2000-03" : x === "week" ? "2000-03-06" : x[0];
};

describe("drill sources", () => {
  it.each(Object.keys(DRILLS).filter((n) => n !== "cash-moves"))("%s queries within the scope", async (name) => {
    const source = DRILLS[name];
    expect(source.title(sample(name))).toBeTruthy();
    await source.rows(sample(name), [7]);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("$1::bigint[] is null");
    expect(params?.[0]).toEqual([7]);
    expect(source.columns[0].key).toBe("property_name");
    expect(source.columns.some((c) => c.sum)).toBe(true);
  });

  it("lists every cash movement of the month, not only the biggest", async () => {
    expect(await DRILLS["cash-moves"].rows("2000-12", null)).toHaveLength(1);
    expect(cashMovements).toHaveBeenCalledWith(null, { from: "2000-12-01", to: "2001-01-01" }, null);
  });

  it("reads the aging column the bucket names, with or without 'days'", async () => {
    await DRILLS.receivables.rows("90+ days", null);
    await DRILLS.receivables.rows("30–60", null);
    expect(query.mock.calls[0][0]).toContain("r.d90_plus");
    expect(query.mock.calls[1][0]).toContain("r.d30_60");
  });

  it("links rows to the unit's ledger and the job", () => {
    expect(DRILLS["ledger-payments"].rowHref!({ property_name: "1 Example St", unit_name: "Unit 101" })).toBe("/ledger/unit?unit=1%20Example%20St%7CUnit%20101");
    expect(DRILLS["ledger-payments"].rowHref!({ property_name: "1 Example St", unit_name: null })).toBeNull();
    expect(DRILLS.jobs.rowHref!({ job_key: "turn:1" })).toBe("/jobs/detail?key=turn%3A1");
  });

  it("accepts only the x values its chart can send", () => {
    expect(validX(DRILLS.receipts, "2000-01")).toBe(true);
    for (const bad of ["", "2000-13", "2000-1", "2000-01'; drop"]) expect(validX(DRILLS.receipts, bad)).toBe(false);
    expect(validX(DRILLS.leads, "2000-01-03")).toBe(true);
    expect(validX(DRILLS.leads, "2000-99-99")).toBe(false);
    for (const b of AR_BUCKETS) expect(validX(DRILLS.receivables, `${b} days`)).toBe(true);
    for (const b of AP_BUCKETS) expect(validX(DRILLS["unpaid-bills"], b)).toBe(true);
    expect(validX(DRILLS["unpaid-bills"], "Late")).toBe(false);
  });

  it("rolls December into the next year", () => {
    expect(monthRange("2000-12")).toEqual({ from: "2000-12-01", to: "2001-01-01" });
  });
});

describe("byBuilding", () => {
  const columns: DrillColumn[] = [{ key: "property_name", label: "Building" }, { key: "paid", label: "Paid", sum: true }, { key: "prepaid", label: "Prepaid", sum: true }];

  it("sums to the cent, puts the most prepaid first and totals everything", () => {
    expect(byBuilding(columns, [
      { property_name: "A", paid: 100.1, prepaid: 0 },
      { property_name: "B", paid: 50, prepaid: 25 },
      { property_name: "A", paid: 100.2, prepaid: null },
      { property_name: null, paid: 1, prepaid: 0 },
    ])).toEqual([
      { property_name: "B", paid: 50, prepaid: 25 },
      { property_name: "A", paid: 200.3, prepaid: 0 },
      { property_name: "No building", paid: 1, prepaid: 0 },
      { property_name: "Total", paid: 251.3, prepaid: 25, rowid: "building-total" },
    ]);
  });

  it("is only a zero total when there is nothing", () => {
    expect(byBuilding(columns, [])).toEqual([{ property_name: "Total", paid: 0, prepaid: 0, rowid: "building-total" }]);
  });
});
