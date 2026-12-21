// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LeasingAgentPage from "@/app/dashboard/leasing-agent/LeasingAgentPage";

const rows = vi.hoisted(() => ({
  expiring: [] as Record<string, unknown>[], renewed: [] as Record<string, unknown>[], relets: [] as Record<string, unknown>[], queries: [] as string[],
}));
const sq = vi.hoisted(() => vi.fn(async (sql: string): Promise<Record<string, unknown>[]> => {
  rows.queries.push(sql);
  if (sql.includes("silver.lease_expirations")) return rows.expiring;
  if (sql.includes("gold.lease_renewals")) return rows.renewed;
  if (sql.includes("gold.relet_uplift")) return rows.relets;
  if (sql.includes("leads_since_first_app")) return [{ vacant: 1, leads_total: 10, leads_since_first_app: 4, apps_total: 1, first_lead: null, avg_days_conv: null, avg_vacant_days: null, avg_ask_vs_market: null }];
  return [];
}));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ label: "Example group", ids: null, isAll: true }), inScope: () => "true", sq }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/dashboard/leasing-agent/moves", useSearchParams: () => new URLSearchParams() }));

const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);

describe("renewals on the moves tab", () => {
  it("lists renewals with old rent, new rent and value, and marks one signed for later", async () => {
    rows.queries = [];
    rows.expiring = [
      { property_name: "1 Example St", unit_name: "unit-101", lease_expires: soon, rent: 1000, market_rent: 1250, renewal_status: "Eligible" },
      { property_name: "1 Example St", unit_name: "unit-102", lease_expires: null, rent: 900, market_rent: null, renewal_status: "Not Eligible" },
    ];
    rows.renewed = [
      { property_name: "1 Example St", unit_name: "unit-201", renewed_on: "2026-11-01", starts_later: false, rent_before: 1000, rent_after: 1050, uplift: 50, uplift_pct: 5, annual_value_added: 600 },
      { property_name: "1 Example St", unit_name: "unit-202", renewed_on: "2999-01-01", starts_later: true, rent_before: 800, rent_after: null, uplift: null, uplift_pct: null, annual_value_added: null },
    ];
    rows.relets = [{ property_name: "1 Example St", unit_name: "unit-301", move_in: "2026-06-01", previous_rent: 900, new_rent: 1000, uplift: 100, uplift_pct: 11.1, annual_value_added: 1200 }];
    render(await LeasingAgentPage({ tab: "moves" }));

    expect(screen.getByText("Annual value added by renewals").parentElement?.textContent).toContain("$600");
    const renewed = screen.getByText("Renewed in the last 90 days").closest("section") as HTMLElement;
    expect(within(renewed).getByRole("cell", { name: "Renewed" })).toBeInTheDocument();
    expect(within(renewed).getByText("Signed, starts later")).toBeInTheDocument();
    expect(within(renewed).getByText("+5%")).toBeInTheDocument();
    const upcoming = screen.getByText("Upcoming lease expirations").closest("section") as HTMLElement;
    expect(within(upcoming).getByText("unit-101")).toBeInTheDocument();
    expect(within(upcoming).getAllByText("Month-to-month").length).toBeGreaterThan(0);
    expect(within(upcoming).getByText("-20%")).toBeInTheDocument();
    const relet = screen.getByText("Re-let uplift, last 12 months").closest("section") as HTMLElement;
    expect(within(relet).getByText("unit-301")).toBeInTheDocument();
    expect(relet.textContent).toContain("Not added to the renewal figure");
  });

  it("runs no renewal query on other tabs", async () => {
    rows.queries = [];
    render(await LeasingAgentPage({ tab: "overview" }));
    expect(rows.queries.some((q) => /lease_renewals|lease_expirations|relet_uplift/.test(q))).toBe(false);
  });
});
