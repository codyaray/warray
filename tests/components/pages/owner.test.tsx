// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OwnerPage from "@/app/owner/page";

const session = vi.hoisted(() => ({ roles: ["admin"] as string[] }));
const data = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/auth/session", () => ({ requirePermission: async () => session }));
vi.mock("@/app/owner/actions", () => ({ addNote: vi.fn(), setNoteDone: vi.fn() }));
vi.mock("@/components/MissingAccounts", () => ({ MissingAccounts: () => null }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ id: "all", label: "Example Group", ids: null, isAll: true }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/owner", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/metrics/owner", () => ({ RECENT_DAYS: 30, ownerData: async () => data.current }));

const full = {
  entities: [{ entity: "Example LLC", buildings: 1, operating: 1000, unpaid_bills: 400, after_bills: 600, monthly_need: 1200, cover: 0.5 }],
  delinquency: [{ unit_id: 1, property_name: "Example Building", unit_name: "unit-101", tenant_name: "Ada Example", tenant_status: "Current", tags: null, amount_receivable: 100.5, d0_30: 100.5, d30_plus: 0, deposit: 0, last_payment_on: "2000-01-02", as_of: "2000-02-01" }],
  funnel: [{ unit_id: 2, property_name: "Example Building", unit_name: "unit-102", rent_roll_status: "Vacant-Unrented", advertised_rent: 900, days_vacant: 12, posted_to_website: true, posted_to_internet: false, leads: 0, showings: 0, showings_completed: 0, showings_canceled: 0, last_showing_at: null, next_showing_at: null, applications: 0, applications_open: 0, applications_screened: 0, applications_approved: 0, open_status: null }],
  work: { opened: 4, completed: 3 },
  openWork: [],
  bills: [],
  notes: [
    { id: 1, section: "delinquency", unit_id: 1, about: "Example Building · unit-101", body: "Paying Friday", written_on: "2000-01-30", done_on: null },
    { id: 2, section: "updates", unit_id: null, about: "Example Group", body: "Inspection passed", written_on: "2000-01-01", done_on: "2000-01-20" },
  ],
  targets: [{ value: "u:1", label: "Example Building · unit-101" }],
  ledgerThrough: "2000-02-01",
};

const page = async () => render(await OwnerPage({ searchParams: Promise.resolve({}) }));

afterEach(() => {
  cleanup();
  session.roles = ["admin"];
});

describe("owner view", () => {
  it("builds the update and puts a unit's note beside its figures", async () => {
    data.current = full;
    await page();
    expect(screen.getByText("Low")).toBeInTheDocument();
    expect(screen.getByText(/1 owe \$101, \$0 of it over 30 days/)).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Ada Example/ })).getByText("Paying Friday")).toBeInTheDocument();
    expect(screen.getByText("Listed, no leads")).toBeInTheDocument();
    expect(screen.getByText(/4 work orders opened, 3 completed/)).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Add a note" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reopen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  });

  it("offers no writing to someone who may only read", async () => {
    data.current = full;
    session.roles = [];
    await page();
    expect(screen.queryByRole("form", { name: "Add a note" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
  });

  it("says so when there is nothing", async () => {
    data.current = { ...full, delinquency: [], notes: [], ledgerThrough: null };
    await page();
    expect(screen.getByText("Nobody owes anything in the last import.")).toBeInTheDocument();
    expect(screen.getByText("No updates written.")).toBeInTheDocument();
  });
});
