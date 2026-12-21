// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LeasingAgentPage from "@/app/dashboard/leasing-agent/LeasingAgentPage";
import { isoDay } from "@/lib/format";
import { parsePeriod } from "@/lib/period";

const rows = vi.hoisted(() => ({ funnel: [] as Record<string, unknown>[], tab: "funnel" }));
const sq = vi.hoisted(() => vi.fn(async (sql: string): Promise<Record<string, unknown>[]> => {
  if (sql.includes("gold.leasing_funnel")) return rows.funnel;
  if (sql.includes("a.fee_paid")) return [{ property_name: "1 Example St", unit_name: "unit-101", received_on: "2000-03-04", status: "Decision Pending", screening: "Done" }];
  if (sql.includes("leads_since_first_app")) return [{ vacant: 1, leads_total: 10, leads_since_first_app: 4, apps_total: 1, first_lead: null, avg_days_conv: null, avg_vacant_days: null, avg_ask_vs_market: null }];
  return [];
}));
const query = vi.hoisted(() => vi.fn(async (sql: string): Promise<Record<string, unknown>[]> => (sql.includes("apps_approved") ? [{ leads: 4, apps: 1, apps_approved: 0, avg_days_conv: null }] : [])));
vi.mock("@/lib/db", () => ({ query }));
vi.mock("@/lib/period-server", () => ({ getPeriod: async () => parsePeriod("t3", new Date("2000-06-15T00:00:00Z")) }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ label: "Example group", ids: null, isAll: true }), inScope: () => "true", sq }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => `/dashboard/leasing-agent/${rows.tab}`, useSearchParams: () => new URLSearchParams() }));

const unit = {
  property_name: "1 Example St", unit_name: "unit-101", rent_roll_status: "Vacant-Unrented", posted_to_website: true, posted_to_internet: false,
  leads: 3, showings: 2, showings_completed: 0, showings_canceled: 2, last_showing_at: "2000-03-02T01:00:00Z", next_showing_at: null,
  applications: 1, applications_open: 1, applications_screened: 1, applications_approved: 0, open_status: "Decision Pending",
};

describe("leasing funnel tab", () => {
  it("shows how far each unit to fill has got, and each application's status", async () => {
    rows.funnel = [unit];
    render(await LeasingAgentPage({ tab: "funnel" }));
    expect(screen.getByText("Application: Decision Pending")).toBeInTheDocument();
    expect(screen.getByText("Website")).toBeInTheDocument();
    expect(screen.getByText("1 of 1")).toBeInTheDocument();
    expect(screen.getByText("Decision Pending")).toBeInTheDocument();
    // 01:00 UTC is read in the viewer's time zone, not cut to the UTC date.
    expect(screen.getByText(isoDay(unit.last_showing_at))).toHaveAttribute("datetime", unit.last_showing_at);
    expect(screen.getByText("Check showing statuses.")).toBeInTheDocument();
  });

  it("says when no showing is recorded", async () => {
    rows.funnel = [];
    render(await LeasingAgentPage({ tab: "funnel" }));
    expect(screen.getByText("None recorded")).toBeInTheDocument();
    expect(screen.queryByText("Check showing statuses.")).not.toBeInTheDocument();
  });

  it("counts leads and applications over the chosen period", async () => {
    rows.tab = "pipeline";
    render(await LeasingAgentPage({ tab: "pipeline" }));
    expect(screen.getByText("Leads, T3")).toBeInTheDocument();
    expect(screen.getByText("Applications → approved, T3")).toBeInTheDocument();
  });

  it("rates applications against only the leads of the same days", async () => {
    rows.tab = "pipeline";
    render(await LeasingAgentPage({ tab: "pipeline" }));
    expect(screen.getByText("25%")).toBeInTheDocument();
  });
});
