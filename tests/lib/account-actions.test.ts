import { beforeEach, describe, expect, it, vi } from "vitest";
import { acceptSuggestions, saveAccount } from "@/app/settings/accounts/actions";

const state = vi.hoisted(() => ({
  chart: [] as unknown[], changed: 1, calls: [] as { sql: string; params?: unknown[] }[], permissions: [] as string[], deny: false, current: null as unknown,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db-write", () => ({
  write: async (permission: string, fn: (db: unknown) => unknown) => {
    state.permissions.push(permission);
    if (state.deny) throw new Error("no access");
    return fn({
      query: async (sql: string, params?: unknown[]) => {
        state.calls.push({ sql, params });
        if (sql.includes("from app.account_mapping where")) return { rows: state.current ? [state.current] : [], rowCount: 0 };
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

beforeEach(() => Object.assign(state, { chart: [], changed: 1, calls: [], permissions: [], deny: false, current: null }));

describe("saveAccount", () => {
  it("stores the one choice, keeps the account's other one, and rebuilds", async () => {
    state.current = { number: "200", role: null, expense_group: "utilities" };
    expect(await saveAccount("200", "role", "escrow")).toEqual({ ok: true });
    expect(state.permissions).toEqual(["org.manage"]);
    expect(sent("insert")).toEqual([{ number: "200", role: "escrow", expense_group: "utilities" }]);
    expect(rebuilt()).toBe(true);
  });

  it("clears a choice, and starts from nothing for an account with no mapping yet", async () => {
    expect(await saveAccount("300", "expense_group", "utilities")).toEqual({ ok: true });
    expect(sent("insert")).toEqual([{ number: "300", role: null, expense_group: "utilities" }]);
    state.current = { number: "300", role: null, expense_group: "utilities" };
    state.calls = [];
    await saveAccount("300", "expense_group", "");
    expect(sent("delete")).toEqual([{ number: "300", role: null, expense_group: null }]);
  });

  it("refuses a value that is not a choice, without touching the database", async () => {
    const result = await saveAccount("100", "role", "owner_of_everything");
    expect(result.ok).toBe(false);
    expect(state.calls).toEqual([]);
  });

  it("does not rebuild when nothing changed", async () => {
    state.changed = 0;
    await saveAccount("100", "role", "escrow");
    expect(rebuilt()).toBe(false);
  });

  it("reports a refusal for someone without the permission and changes nothing", async () => {
    state.deny = true;
    const result = await saveAccount("100", "role", "escrow");
    expect(result.ok).toBe(false);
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
