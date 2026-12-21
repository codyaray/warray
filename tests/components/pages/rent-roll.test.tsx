// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import RentRollPage from "@/app/rent-roll/page";

const data = vi.hoisted(() => ({ unpriced: [] as Record<string, unknown>[] }));
vi.mock("@/lib/auth/session", () => ({ requirePermission: vi.fn() }));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ label: "Example group", ids: null, isAll: true }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/rent-roll", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/metrics/rent-roll", async (orig) => ({
  ...(await orig<typeof import("@/lib/metrics/rent-roll")>()),
  rentRollUnits: async () => [
    { property_id: 1, property_name: "1 Example St", unit_name: "unit-101", status: "Current", is_occupied: true, current_rent: 1000, market_rent: 1200 },
    { property_id: 1, property_name: "1 Example St", unit_name: "unit-102", status: "Vacant-Unrented", is_occupied: false, current_rent: 0, market_rent: 1500 },
  ],
  addOnsByType: async () => [{ property_id: 1, property_name: "1 Example St", item_type: "Parking", rented: 2, priced: 1, monthly: 100 }],
  unpricedAddOns: async () => data.unpriced,
}));

describe("rent roll page", () => {
  it("shows vacant units at no current rent, and totals both ways", async () => {
    data.unpriced = [{ property_name: "1 Example St", item_name: "Spot 7", item_type: "Parking", unit_name: "unit-101" }];
    render(await RentRollPage());
    expect(screen.getByText("unit-102")).toBeInTheDocument();
    expect(screen.getByText("Contractual recurring revenue").parentElement).toHaveTextContent("$1,100");
    expect(screen.getByText("Same, if every unit rented at market").parentElement).toHaveTextContent("$2,800");
    expect(screen.getByText("Rented add-ons").parentElement).toHaveTextContent("2 rented items");
  });

  it("warns about unpriced rented add-ons and lists them", async () => {
    data.unpriced = [{ property_name: "1 Example St", item_name: "Spot 7", item_type: "Parking", unit_name: "unit-101" }];
    render(await RentRollPage());
    expect(screen.getByText(/The total is low until 1 rented add-on has a price/)).toBeInTheDocument();
    expect(within(screen.getByText("Rented add-ons with no price").closest("section, div")!.parentElement!).getByText("Spot 7")).toBeInTheDocument();
  });

  it("says nothing about prices when every rented add-on has one", async () => {
    data.unpriced = [];
    render(await RentRollPage());
    expect(screen.queryByText(/The total is low/)).not.toBeInTheDocument();
  });
});
