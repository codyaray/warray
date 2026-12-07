// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MissingAccounts } from "@/components/MissingAccounts";
import { accountText } from "@/lib/metrics/accounts";

const state = vi.hoisted(() => ({ mapped: [] as { role: string; account: string }[], ungrouped: 0, roles: ["admin"] as string[] }));
vi.mock("@/lib/auth/session", () => ({ requireSession: async () => ({ roles: state.roles }) }));
vi.mock("@/lib/db", () => ({ query: async (sql: string) => (sql.includes("count(*)") ? [{ n: state.ungrouped }] : state.mapped) }));

beforeEach(() => Object.assign(state, { mapped: [], ungrouped: 0, roles: ["admin"] }));

describe("MissingAccounts", () => {
  it("names the unmapped roles and links an admin to the mapping", async () => {
    state.mapped = [{ role: "operating_cash", account: "100 Example Cash" }];
    render(await MissingAccounts({ needs: ["operating_cash", "escrow", "rent_income"] }));
    expect(screen.getByText(/No account is mapped for: lender escrow, rent income\./)).toBeInTheDocument();
    expect(screen.queryByText(/operating cash/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Map accounts" })).toHaveAttribute("href", "/settings/accounts");
  });

  it("counts expense accounts with no group, only on pages that need groups", async () => {
    state.ungrouped = 2;
    expect(await MissingAccounts({ needs: [] })).toBeNull();
    render(await MissingAccounts({ needs: ["expense_groups"] }));
    expect(screen.getByText(/2 expense accounts have no expense group and count as Other operating/)).toBeInTheDocument();
  });

  it("tells someone who cannot map to ask an admin", async () => {
    state.roles = ["accountant"];
    state.ungrouped = 1;
    render(await MissingAccounts({ needs: ["expense_groups"] }));
    expect(screen.getByText(/1 expense account has no expense group and counts/)).toBeInTheDocument();
    expect(screen.getByText(/Ask an admin/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows nothing when everything needed is mapped", async () => {
    state.mapped = [{ role: "escrow", account: "200 Example Escrow" }];
    expect(await MissingAccounts({ needs: ["escrow", "expense_groups"] })).toBeNull();
  });
});

describe("accountText", () => {
  it("names the mapped accounts, counts many, and falls back to plain words", async () => {
    state.mapped = [1, 2, 3, 4].map((n) => ({ role: "loan", account: `${n} Example Loan` })).concat({ role: "escrow", account: "9 Example Escrow" });
    expect(await accountText("escrow", "the escrow account")).toBe("9 Example Escrow");
    expect(await accountText("loan", "the loan account")).toBe("4 mapped accounts");
    expect(await accountText("rent_income", "the rent account")).toBe("the rent account");
  });
});
