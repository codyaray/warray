// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AccountantPage from "@/app/dashboard/accountant/AccountantPage";
import { parsePeriod } from "@/lib/period";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/dashboard/accountant", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/Chart", () => ({ Chart: () => null }));
vi.mock("@/components/MissingAccounts", () => ({ MissingAccounts: () => null }));
vi.mock("@/components/Tabs", () => ({ Tabs: ({ tabs }: { tabs: { content: React.ReactNode }[] }) => <>{tabs[0].content}</> }));
vi.mock("@/components/ui", () => ({
  Callout: () => null, Card: ({ children }: { children: React.ReactNode }) => <>{children}</>, DataTable: () => null, ScopeNote: () => null,
  Tile: ({ label, value, note }: { label: string; value: string; note?: string }) => <p>{`${label}: ${value} ${note ?? ""}`}</p>,
}));
vi.mock("@/lib/period-server", () => ({ getPeriod: async () => parsePeriod("r:2000-01:2000-02") }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ id: "all", label: "All", ids: null, isAll: true }) }));
vi.mock("@/lib/metrics/accountant", () => ({
  accountantData: async () => ({
    integrity: { debit: 0, credit: 0, lines: 1, txns: 1, unbalanced_txns: 0 },
    cash: [{ month: "2000-01", operating: 100 }, { month: "2000-02", operating: 200 }, { month: "2000-03", operating: 300 }],
    deposits: [], receipts: [], billsMonthly: [], apAging: [], unpaidBills: [], arAging: [],
    equity: [{ month: "1999-12", distributions: 5, contributions: 0 }, { month: "2000-01", distributions: 10, contributions: 1 }, { month: "2000-02", distributions: 20, contributions: 2 }, { month: "2000-03", distributions: 999, contributions: 0 }],
  }),
}));

describe("accountant overview", () => {
  it("reads cash at the end of the period and sums distributions inside it", async () => {
    render(await AccountantPage({ tab: "overview" }));
    expect(screen.getByText(/^Operating cash \(GL\): \$200 /)).toBeInTheDocument();
    expect(screen.getByText(/^Owner distributions, Jan 2000 – Feb 2000: \$30 Contributions \$3/)).toBeInTheDocument();
  });
});
