// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CashFlowPage from "@/app/cash-flow/page";
import { parsePeriod } from "@/lib/period";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/cash-flow", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth/session", () => ({ requirePermission: async () => ({ roles: [] }) }));
vi.mock("@/components/Chart", () => ({ Chart: () => null }));
vi.mock("@/components/MissingAccounts", () => ({ MissingAccounts: () => null }));
vi.mock("@/components/ui", () => ({
  Breadcrumb: () => null, Callout: () => null, Card: () => null, DataTable: () => null,
  Tile: ({ label, value }: { label: string; value: string }) => <p>{`${label}: ${value}`}</p>,
}));
vi.mock("@/lib/period-server", () => ({ getPeriod: async () => parsePeriod("r:2022-01:2022-03") }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ id: "all", label: "All", ids: null, isAll: true }) }));
// The monthly series stops 24 months back, so it has nothing for a range this old.
vi.mock("@/lib/metrics/cashflow", () => ({
  cashFlowMonthly: async () => [],
  cashFlowByProperty: async () => [1, 2].map((n) => ({ id: `p:${n}`, name: "Example House", noi: 500, debt_service: 200, cfads: 300, distributions: 100, contributions: 0, net: 200 })),
}));

describe("cash flow totals", () => {
  it("covers a period older than the monthly charts", async () => {
    render(await CashFlowPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText("NOI: $1,000")).toBeInTheDocument();
    expect(screen.getByText("Debt service: $400")).toBeInTheDocument();
    expect(screen.getByText("Cash flow after distributions: $400")).toBeInTheDocument();
  });
});
