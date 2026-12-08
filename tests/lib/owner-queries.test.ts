import { expect, it, vi } from "vitest";
import { ownerData } from "@/lib/metrics/owner";

const seen = vi.hoisted(() => [] as { sql: string; ids: number[] | null }[]);
vi.mock("@/lib/db", () => ({ query: async () => [{ through: "2000-02-01" }] }));
vi.mock("@/lib/metrics/cashflow", () => ({ cashByProperty: async () => [{ id: "p:1", operating: 500, monthly_need: 1000 }] }));
vi.mock("@/lib/metrics/leasing", () => ({ leasingFunnel: async () => [] }));
vi.mock("@/lib/scope", () => ({
  inScope: (col: string) => `scoped(${col})`,
  sq: async (sql: string, ids: number[] | null) => {
    seen.push({ sql, ids });
    if (sql.includes("unpaid_bills")) return [{ property_id: 1, entity: "Example LLC", building: "1 Example St", unpaid_bills: 100 }];
    if (sql.includes("as opened")) return [{ opened: 2, completed: 1 }];
    return [];
  },
}));

it("narrows every query to the buildings in view and nets cash against unpaid bills", async () => {
  const d = await ownerData([1]);
  expect(seen.length).toBeGreaterThan(0);
  for (const q of seen) {
    expect(q.sql).toContain("scoped(");
    expect(q.ids).toEqual([1]);
  }
  expect(d.entities).toEqual([{ entity: "1 Example St", buildings: 1, operating: 500, unpaid_bills: 100, after_bills: 400, monthly_need: 1000, cover: 0.4 }]);
  expect(d.work).toEqual({ opened: 2, completed: 1 });
  expect(d.ledgerThrough).toBe("2000-02-01");
});
