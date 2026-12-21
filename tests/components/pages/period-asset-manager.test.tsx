// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AssetManagerPage from "@/app/dashboard/asset-manager/AssetManagerPage";
import { parsePeriod } from "@/lib/period";

const period = vi.hoisted(() => ({ id: "r:2000-01:2000-03" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/dashboard/asset-manager", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/Chart", () => ({ Chart: () => null }));
vi.mock("@/components/MissingAccounts", () => ({ MissingAccounts: () => null }));
vi.mock("@/components/FixedCosts", () => ({ FixedCostsCard: ({ periodLabel }: { periodLabel: string }) => <p>{`Fixed costs for ${periodLabel}`}</p> }));
vi.mock("@/components/Tabs", () => ({ Tabs: ({ tabs, initialTab }: { tabs: { id: string; content: React.ReactNode }[]; initialTab: string }) => <>{tabs.find((t) => t.id === initialTab)?.content}</> }));
vi.mock("@/components/ui", () => ({
  Callout: () => null, Card: ({ children }: { children: React.ReactNode }) => <>{children}</>, DataTable: () => null, ScopeNote: () => null, WatchList: () => null,
  Tile: ({ label, value, note }: { label: string; value: string; note?: string }) => <p>{`${label}: ${value} | ${note ?? ""}`}</p>,
}));
vi.mock("@/lib/period-server", () => ({ getPeriod: async () => parsePeriod(period.id) }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ id: "all", label: "All", ids: null, isAll: true }) }));
vi.mock("@/lib/metrics/anomalies", () => ({ watchList: async () => [] }));
vi.mock("@/lib/metrics/cashflow", () => ({ cashByProperty: async () => [], cashSeries: async () => [] }));
vi.mock("@/lib/metrics/pnl", () => ({ fixedCosts: async () => ({ rows: [], lastTax: null }) }));
vi.mock("@/lib/metrics/portfolio", () => ({
  asPeriod: (p: unknown[]) => p,
  portfolioData: async () => ({ props: [], settings: { cap_rate_low: 6, cap_rate_high: 7, target_ltv: 75, target_dscr: 1.25, market_rate: null, appreciation_rate: null, land_share: null, tax_rate: null } }),
}));
const month = (m: string, revenue: number) => ({ month: m, revenue, opex: 400, interest: 100, principal: 100, distributions: 50, cash_flow: revenue - 600 });
vi.mock("@/lib/metrics/asset", () => ({
  assetData: async () => ({
    perf: [month("1999-12", 99999), month("2000-01", 1000), month("2000-02", 1000), month("2000-03", 1000), month("2000-04", 99999)],
    gpr: [{ month: "2000-01", gpr: 2000, collected: 1000 }, { month: "2000-02", gpr: 2000, collected: 1000 }, { month: "2000-03", gpr: 2000, collected: 1000 }],
    budget: [], loans: [], byProperty: [], units: 10,
    tiles: { loss_to_lease_pct: null, loss_to_lease: 0 },
  }),
}));

describe("asset manager overview", () => {
  it("totals only the months inside the period", async () => {
    render(await AssetManagerPage({ tab: "overview" }));
    expect(screen.getByText(/^NOI, Jan 2000 – Mar 2000: \$1,800 \| Margin 60%/)).toBeInTheDocument();
    expect(screen.getByText(/^DSCR, Jan 2000 – Mar 2000: 3\.00x/)).toBeInTheDocument();
    expect(screen.getByText(/^Operating expense ratio, Jan 2000 – Mar 2000: 40%/)).toBeInTheDocument();
    expect(screen.getByText(/^Cash flow after distributions, Jan 2000 – Mar 2000: \$1,050 \| \$1,200 after debt service, less \$150 distributions/)).toBeInTheDocument();
    expect(screen.getByText(/^Rent collected ÷ gross potential rent: 50% \| Jan 2000 – Mar 2000: \$3,000 of \$6,000/)).toBeInTheDocument();
  });

  it("hands the period to the fixed costs card", async () => {
    render(await AssetManagerPage({ tab: "overview" }));
    expect(screen.getByText("Fixed costs for Jan 2000 – Mar 2000")).toBeInTheDocument();
  });

  it("scales the period's NOI and operating expense to a year", async () => {
    render(await AssetManagerPage({ tab: "income" }));
    expect(screen.getByText(/^NOI, Jan 2000 – Mar 2000, annualised: \$7,200/)).toBeInTheDocument();
    expect(screen.getByText(/^Operating expense per unit, Jan 2000 – Mar 2000, annualised: \$480/)).toBeInTheDocument();
  });

  it("labels the default period T12 and reads cash at the end of the period", async () => {
    period.id = "t12";
    render(await AssetManagerPage({ tab: "overview" }));
    expect(screen.getByText(/^Operating expense ratio, T12:/)).toBeInTheDocument();
    expect(screen.getByText(/^Cash vs reserves, end of /)).toBeInTheDocument();
  });
});
