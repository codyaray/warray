// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountMappingPage from "@/app/settings/accounts/page";

const state = vi.hoisted(() => ({ chart: [] as unknown[], allowed: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/settings/accounts", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth/session", () => ({
  requirePermission: async () => {
    if (!state.allowed) throw new Error("no access");
    return { roles: ["admin"] };
  },
}));
vi.mock("@/components/MissingAccounts", () => ({ MissingAccounts: () => null }));
vi.mock("@/app/settings/accounts/actions", () => ({ saveMapping: vi.fn(), acceptSuggestions: vi.fn() }));
vi.mock("@/lib/metrics/accounts", () => ({ chartOfAccounts: async () => state.chart }));

const account = (number: string | null, name: string, appfolio_type: string, role: string | null = null, expense_group: string | null = null) =>
  ({ number, name, appfolio_type, role, expense_group });
const open = async (show?: string) => render(await AccountMappingPage({ searchParams: Promise.resolve({ show }) }));

beforeEach(() => {
  state.allowed = true;
  state.chart = [
    account("100", "Example Cash", "Cash", "operating_cash"),
    account("500", "Water", "Expense"),
    account("600", "Example Prepaid", "Asset"),
    account(null, "Unnumbered", "Asset"),
  ];
});

describe("account mapping page", () => {
  it("opens on accounts with a role or a gap, with their selects and the suggestions", async () => {
    await open();
    expect(screen.getByRole("combobox", { name: "Role of 100 Example Cash" })).toHaveValue("operating_cash");
    expect(screen.getByRole("combobox", { name: "Expense group of 500 Water" })).toHaveValue("");
    expect(screen.queryByRole("combobox", { name: "Role of 600 Example Prepaid" })).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Accept the suggestion for 500 Water" })).toBeChecked();
    expect(screen.getByText("Expense group: Utilities")).toBeInTheDocument();
  });

  it("lists every account, offering expense groups for expense accounts only", async () => {
    await open("all");
    expect(screen.getByRole("combobox", { name: "Role of 600 Example Prepaid" })).toHaveValue("");
    expect(screen.queryByRole("combobox", { name: "Expense group of 600 Example Prepaid" })).not.toBeInTheDocument();
    expect(screen.getByText("No account number")).toBeInTheDocument();
  });

  it("filters by AppFolio type", async () => {
    await open("Cash");
    expect(screen.getByRole("combobox", { name: "Role of 100 Example Cash" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Role of 500 Water" })).not.toBeInTheDocument();
  });

  it("says when there is no chart yet", async () => {
    state.chart = [];
    await open();
    expect(screen.getByText(/No chart of accounts yet/)).toBeInTheDocument();
  });

  it("does not render for someone who may not manage the organization", async () => {
    state.allowed = false;
    await expect(open()).rejects.toThrow("no access");
  });
});
