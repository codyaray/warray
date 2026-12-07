import { beforeEach, describe, expect, it, vi } from "vitest";
import { acceptSuggestions, saveMapping } from "@/app/settings/accounts/actions";

const state = vi.hoisted(() => ({
  chart: [] as unknown[], changed: 1, calls: [] as { sql: string; params?: unknown[] }[], permissions: [] as string[], deny: false,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db-write", () => ({
  write: async (permission: string, fn: (db: unknown) => unknown) => {
    state.permissions.push(permission);
    if (state.deny) throw new Error("no access");
    return fn({
      query: async (sql: string, params?: unknown[]) => {
        state.calls.push({ sql, params });
        return { rows: state.chart, rowCount: state.changed };
      },
    });
  },
}));

const form = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};
const sent = (start: string) => JSON.parse(String(state.calls.find((c) => c.sql.trim().startsWith(start))!.params![0]));
const rebuilt = () => state.calls.some((c) => c.sql.includes("silver.refresh_accounts()"));

beforeEach(() => Object.assign(state, { chart: [], changed: 1, calls: [], permissions: [], deny: false }));

describe("saveMapping", () => {
  it("stores what was chosen, drops anything unknown, and rebuilds", async () => {
    await saveMapping(form([
      ["number", "100"], ["role:100", "operating_cash"],
      ["number", "200"], ["role:200", ""], ["group:200", "utilities"],
      ["number", "300"], ["role:300", "owner_of_everything"], ["group:300", "nonsense"],
    ]));
    expect(state.permissions).toEqual(["org.manage"]);
    expect(sent("insert")).toEqual([
      { number: "100", role: "operating_cash", expense_group: null },
      { number: "200", role: null, expense_group: "utilities" },
      { number: "300", role: null, expense_group: null },
    ]);
    expect(rebuilt()).toBe(true);
  });

  it("does not rebuild when nothing changed", async () => {
    state.changed = 0;
    await saveMapping(form([["number", "100"], ["role:100", "escrow"]]));
    expect(rebuilt()).toBe(false);
  });

  it("changes nothing for someone without the permission", async () => {
    state.deny = true;
    await expect(saveMapping(form([["number", "100"]]))).rejects.toThrow("no access");
    expect(state.calls).toEqual([]);
  });
});

describe("acceptSuggestions", () => {
  it("applies only the ticked suggestions, worked out from the chart", async () => {
    state.chart = [
      { number: "100", name: "Operating Cash", appfolio_type: "Cash", role: null, expense_group: null },
      { number: "200", name: "Water", appfolio_type: "Expense", role: null, expense_group: null },
    ];
    await acceptSuggestions(form([["accept", "200"], ["accept", "999"]]));
    expect(state.permissions).toEqual(["org.manage"]);
    expect(sent("insert")).toEqual([{ number: "200", role: null, expense_group: "utilities" }]);
    expect(rebuilt()).toBe(true);
  });
});
