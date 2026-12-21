// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdminHome from "@/app/page";
import { parsePeriod } from "@/lib/period";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireSession: async () => ({ roles: [] }) }));
vi.mock("@/lib/auth/permissions", () => ({ can: () => true, homeFor: () => "/" }));
vi.mock("@/components/MissingAccounts", () => ({ MissingAccounts: () => null }));
vi.mock("@/components/ui", () => ({
  Callout: () => null, ScopeNote: () => null, Section: () => null,
  Tile: ({ label, value }: { label: string; value: string }) => <p>{`${label}: ${value}`}</p>,
}));
vi.mock("@/lib/period-server", () => ({ getPeriod: async () => parsePeriod("r:2000-01:2000-03") }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ id: "all", label: "All", ids: null, isAll: true }) }));
const homeData = vi.hoisted(() => vi.fn(async () => ({
  facts: { units: 10, occupied: 9, open_wo: 1, unpaid: 0, leads_p: 7, noi_t12: 1234, delinquent: 0 },
  sync: { last_ok: null, runs: 1, rows: 0, failed: 0 },
})));
vi.mock("@/lib/metrics/home", () => ({ homeData }));

describe("admin home", () => {
  it("asks for, and labels, the figures of the chosen period", async () => {
    render(await AdminHome());
    expect(homeData).toHaveBeenCalledWith(null, expect.objectContaining({ from: "2000-01-01", to: "2000-04-01" }));
    expect(screen.getByText("NOI, Jan 2000 – Mar 2000: $1,234")).toBeInTheDocument();
    expect(screen.getByText("New leads, Jan 2000 – Mar 2000: 7")).toBeInTheDocument();
  });
});
