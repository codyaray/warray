import { beforeEach, describe, expect, it, vi } from "vitest";
import { recoveryPct, utilityByMonth, utilityByProperty, withTotal } from "@/lib/metrics/utility-recovery";

const query = vi.hoisted(() => vi.fn(async (..._args: unknown[]): Promise<unknown[]> => []));
vi.mock("@/lib/db", () => ({ query }));
vi.mock("@/lib/scope", () => ({ inScope: () => "true" }));

const period = { id: "t12", label: "Last 12 months", from: "2026-01-01", to: "2027-01-01", months: 12 };

describe("recoveryPct", () => {
  it("is recovered over cost, as a percentage", () => {
    expect(recoveryPct(60, 200)).toBe(30);
    expect(recoveryPct(250, 200)).toBe(125);
  });

  it("has no percentage when there was no cost", () => {
    expect(recoveryPct(50, 0)).toBeNull();
    expect(recoveryPct(0, 0)).toBeNull();
  });
});

describe("withTotal", () => {
  it("gives each row its percentage and ends with the sum, so a lumpy month does not mislead", () => {
    const rows = withTotal([
      { key: "2026-01", label: "Jan 26", cost: 0, recovered: 100 },
      { key: "2026-02", label: "Feb 26", cost: 400, recovered: 100 },
    ]);
    expect(rows.map((r) => r.pct)).toEqual([null, 25, 50]);
    expect(rows[2]).toEqual({ key: "total", label: "Total", cost: 400, recovered: 200, pct: 50 });
  });

  it("is a zero total with nothing in the range", () => {
    expect(withTotal([])).toEqual([{ key: "total", label: "Total", cost: 0, recovered: 0, pct: null }]);
  });
});

describe("queries", () => {
  beforeEach(() => query.mockClear());

  it("read the scope ids and period, and label months", async () => {
    query.mockResolvedValueOnce([{ key: "2026-03", cost: 300, recovered: 150 }]);
    const rows = await utilityByMonth([7], period);
    expect(query.mock.calls[0][1]).toEqual([[7], "2026-01-01", "2027-01-01"]);
    expect(query.mock.calls[0][0]).toContain("gold.utility_recovery_monthly");
    expect(rows.map((r) => [r.label, r.pct])).toEqual([["Mar 26", 50], ["Total", 50]]);
  });

  it("name each building and add the total", async () => {
    query.mockResolvedValueOnce([
      { key: "1", label: "1 Example St", cost: 200, recovered: 0 },
      { key: "2", label: "2 Sample Ave", cost: 100, recovered: 100 },
    ]);
    const rows = await utilityByProperty(null, period);
    expect(query.mock.calls[0][1]).toEqual([null, "2026-01-01", "2027-01-01"]);
    expect(rows.map((r) => [r.label, r.pct])).toEqual([["1 Example St", 0], ["2 Sample Ave", 100], ["Total", rows[2].pct]]);
    expect(rows[2].pct).toBeCloseTo(33.33, 1);
  });
});
