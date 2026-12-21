// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PropertyManagerPage from "@/app/dashboard/property-manager/PropertyManagerPage";
import { parsePeriod } from "@/lib/period";

const period = vi.hoisted(() => ({ id: "r:2000-01:2000-02" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/dashboard/property-manager", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth/session", () => ({ requireSession: async () => ({ roles: [] }) }));
vi.mock("@/lib/auth/permissions", () => ({ can: () => false }));
vi.mock("@/components/Chart", () => ({ Chart: () => null }));
vi.mock("@/components/MissingAccounts", () => ({ MissingAccounts: () => null }));
vi.mock("@/components/Tabs", () => ({ Tabs: ({ tabs }: { tabs: { content: React.ReactNode }[] }) => <>{tabs[0].content}</> }));
vi.mock("@/components/ui", () => ({
  Callout: () => null, Card: ({ children }: { children: React.ReactNode }) => <>{children}</>, DataTable: () => null, ScopeNote: () => null, WatchList: () => null,
  Tile: ({ label, value, note }: { label: string; value: string; note?: string }) => <p>{`${label}: ${value} | ${note ?? ""}`}</p>,
}));
vi.mock("@/lib/period-server", () => ({ getPeriod: async () => parsePeriod(period.id) }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ id: "all", label: "All", ids: null, isAll: true }) }));
vi.mock("@/lib/metrics/anomalies", () => ({ watchList: async () => [] }));
vi.mock("@/lib/metrics/property", () => ({
  propertyData: async () => ({
    occupancy: [{ month: "2000-01", physical: 80, units: 10, occupied: 8 }, { month: "2000-02", physical: 90, units: 10, occupied: 9 }, { month: "2000-03", physical: 50, units: 10, occupied: 5 }],
    collection: [
      { month: "2000-01", scheduled: 1000, collected_in_month: 900, pct_in_month: 90, arrears_current: 50, balance_former_tenants: 1 },
      { month: "2000-02", scheduled: 1000, collected_in_month: 700, pct_in_month: 70, arrears_current: 80, balance_former_tenants: 2 },
      { month: "2000-03", scheduled: 1000, collected_in_month: 100, pct_in_month: 10, arrears_current: 999, balance_former_tenants: 3 }],
    tiles: { units: 10, occupied: 7, vacant: 2, notice: 1, past_due_units: 0, past_due: 0, rent_sched: 0, leases_60: 0, mtm: 0, open_wo: 0, avg_age: null, urgent_open: 0 },
    delinquency: [], delinquentUnits: [], expirations: [], woOpen: [], byProperty: [], vacantRent: 0,
    woMonthly: [{ month: "2000-01", resident_days_to_complete: 2 }, { month: "2000-02", resident_days_to_complete: 4 }, { month: "2000-03", resident_days_to_complete: 40 }],
    turns: [{ month: "2000-01", avg_days: 10 }, { month: "2000-02", avg_days: 20 }, { month: "2000-03", avg_days: 90 }],
  }),
}));

describe("property manager overview", () => {
  it("collects rent, unpaid rent and turn time over the period only", async () => {
    render(await PropertyManagerPage({ tab: "overview" }));
    expect(screen.getByText(/^Rent collected ÷ gross scheduled rent: 80% \| Jan 2000 – Feb 2000: \$1,600 of \$2,000/)).toBeInTheDocument();
    expect(screen.getByText(/^Unpaid rent at period end: \$80 /)).toBeInTheDocument();
    expect(screen.getByText(/^Unit turn time, Jan 2000 – Feb 2000: 15 d/)).toBeInTheDocument();
  });

  it("reads occupancy from the month-end history when the period ended in the past", async () => {
    render(await PropertyManagerPage({ tab: "overview" }));
    expect(screen.getByText(/^Physical occupancy at period end: 90% \| 9 of 10 units at the end of 2000-02/)).toBeInTheDocument();
  });
});
