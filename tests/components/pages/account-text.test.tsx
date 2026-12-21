// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CashPage from "@/app/cash/page";
import CostsPage from "@/app/costs/page";
import LedgerPage from "@/app/ledger/LedgerPage";
import ParkingPage from "@/app/parking/page";
import { parsePeriod } from "@/lib/period";

vi.mock("@/lib/auth/session", () => ({ requirePermission: async () => ({ roles: [] }) }));
vi.mock("@/components/Chart", () => ({ Chart: () => null }));
vi.mock("@/components/Tabs", () => ({ Tabs: ({ tabs }: { tabs: { id: string; content: React.ReactNode }[] }) => <>{tabs[0].content}</> }));
vi.mock("@/components/UnitPicker", () => ({ UnitPicker: () => null }));
vi.mock("@/components/MissingAccounts", () => ({ MissingAccounts: ({ needs }: { needs: string[] }) => <p>{`needs ${needs.join(" ")}`}</p> }));
vi.mock("@/components/ui", () => ({
  Breadcrumb: () => null, ScopeNote: () => null, DataTable: ({ columns }: { columns: { label: string }[] }) => <p>{columns.map((c) => c.label).join(" | ")}</p>,
  Callout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Card: ({ title, desc, children }: { title: string; desc?: React.ReactNode; children: React.ReactNode }) => <section><h2>{title}</h2><p>{desc}</p>{children}</section>,
  Tile: ({ label, note }: { label: string; note?: string }) => <p>{`${label}: ${note ?? ""}`}</p>,
}));
vi.mock("@/lib/period-server", () => ({ getPeriod: async () => parsePeriod() }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ id: "all", label: "All", ids: null, isAll: true }) }));
vi.mock("@/lib/metrics/accounts", () => ({ accountText: async (role: string) => `<${role} account>` }));
vi.mock("@/lib/metrics/cashflow", () => ({ cashByProperty: async () => [], cashSeries: async () => [], cashMovements: async () => ({ byCategory: [], byMonth: [], big: [] }), escrowHistory: async () => [] }));
vi.mock("@/lib/metrics/costs", () => ({ costSummary: async () => [], unclassified: async () => [] }));
vi.mock("@/lib/metrics/utility-recovery", () => ({ utilityByMonth: async () => [{ key: "total", label: "Total", cost: 0, recovered: 0, pct: null }], utilityByProperty: async () => [] }));
vi.mock("@/lib/metrics/parking", () => ({ rentableByType: async () => [], rentableItems: async () => [], parkingIncome: async () => [], parkingUnits: async () => [] }));
vi.mock("@/lib/metrics/rent-roll", () => ({ rentRollUnits: async () => [] }));
vi.mock("@/lib/metrics/ledger", () => ({ ledgerData: async () => ({ rows: [], recon: [], rollup: [], units: [], ar: { ledger_current: 0, ar_total: 0 } }) }));

describe("pages name the organization's own accounts", () => {
  it("cash: the escrow account", async () => {
    render(await CashPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/running total of <escrow account>/)).toBeInTheDocument();
    expect(screen.getByText(/^needs operating_cash/)).toBeInTheDocument();
  });

  it("parking: the parking income account", async () => {
    render(await ParkingPage());
    expect(screen.getByText("Parking income, last 12 months: Posted to <parking_income account> in the ledger")).toBeInTheDocument();
    expect(screen.getByText("needs parking_income")).toBeInTheDocument();
  });

  it("rent ledger: the rent account", async () => {
    render(await LedgerPage({ tab: "portfolio", unit: null }));
    expect(screen.getByText(/rent charged \(<rent_income account>\)/)).toBeInTheDocument();
    expect(screen.getByText("needs rent_income")).toBeInTheDocument();
  });

  it("costs: a card column with no company name", async () => {
    render(await CostsPage());
    expect(screen.getByText(/Management card \| Journal entry/)).toBeInTheDocument();
  });
});
