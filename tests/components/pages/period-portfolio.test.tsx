// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PortfolioPage from "@/app/portfolio/PortfolioPage";
import type { PropertyView } from "@/lib/metrics/portfolio";
import { parsePeriod } from "@/lib/period";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/portfolio/returns", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/Chart", () => ({ Chart: () => null }));
vi.mock("@/components/MissingAccounts", () => ({ MissingAccounts: () => null }));
vi.mock("@/components/Tabs", () => ({ Tabs: ({ tabs, initialTab }: { tabs: { id: string; content: React.ReactNode }[]; initialTab: string }) => <>{tabs.find((t) => t.id === initialTab)?.content}</> }));
vi.mock("@/components/ui", () => ({
  Callout: () => null, Card: ({ children }: { children: React.ReactNode }) => <>{children}</>, DataTable: () => null, ScopeNote: () => null,
  Tile: ({ label, value, note }: { label: string; value: string; note?: string }) => <p>{`${label}: ${value} | ${note ?? ""}`}</p>,
}));
vi.mock("@/lib/period-server", () => ({ getPeriod: async () => parsePeriod("r:2000-01:2000-03") }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ id: "all", label: "All", ids: null, isAll: true }) }));

// A building whose last 12 months look nothing like the chosen quarter: only the quarter's figures may reach the returns.
const house = {
  property_id: 1, name: "Example House", entity: "Example LLC", units: 4, occupied: 4, value_mid: 400000, value_low: 400000, value_high: 400000, value_basis: "test",
  loan_balance: 100000, lender: "Example Bank", rate: 4, cash_invested: 100000, contributions: 100000, distributions: 0, purchase_price: null, annual_depreciation: null,
  noi_t12: 50000, rev_t12: 90000, opex_t12: 40000, interest_t12: 1, principal_t12: 1, dist_t12: 0, noi_run: 50000, stab_noi: 50000, debt_service: 2,
  noi_p: 12000, rev_p: 30000, opex_p: 18000, interest_p: 2000, principal_p: 1000, dist_p: 500,
  tax_t3: 0, tax_est_annual: 0, gl_basis: 0, gl_loan_proceeds: 0, repair_spend_24m: 0, ltv: 25, dscr: 1, basis_used: null, maturity: null,
} as unknown as PropertyView;
vi.mock("@/lib/metrics/portfolio", async (orig) => ({
  ...(await orig<typeof import("@/lib/metrics/portfolio")>()),
  portfolioData: async () => ({ props: [house], settings: { cap_rate_low: 6, cap_rate_high: 7, target_ltv: 75, target_dscr: 1.25, market_rate: null, appreciation_rate: null, land_share: null, tax_rate: null } }),
}));

describe("portfolio returns", () => {
  it("measures cash-on-cash from the chosen period, annualised", async () => {
    render(await PortfolioPage({ tab: "returns" }));
    // Period cash flow after debt service is 12,000 - 2,000 - 1,000 = 9,000 a year on 100,000 invested.
    expect(screen.getByText(/^Cash-on-cash, Jan 2000 – Mar 2000, annualised: 9%/)).toBeInTheDocument();
    expect(screen.getByText(/^Cash yield on equity, Jan 2000 – Mar 2000, annualised: /)).toBeInTheDocument();
  });

  it("shows the period's debt service on the overview tab", async () => {
    render(await PortfolioPage({ tab: "sreo" }));
    expect(screen.getByText("Annual debt service: $3,000 | Interest + principal, Jan 2000 – Mar 2000, annualised")).toBeInTheDocument();
  });
});
