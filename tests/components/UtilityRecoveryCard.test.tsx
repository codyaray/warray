// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UtilityRecoveryCard } from "@/components/UtilityRecoveryCard";
import { withTotal } from "@/lib/metrics/utility-recovery";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/costs", useSearchParams: () => new URLSearchParams() }));

const months = withTotal([
  { key: "2026-01", label: "Jan 26", cost: 0, recovered: 100 },
  { key: "2026-02", label: "Feb 26", cost: 400, recovered: 100 },
]);
const buildings = withTotal([
  { key: "1", label: "1 Example St", cost: 300, recovered: 150 },
  { key: "2", label: "2 Sample Ave", cost: 100, recovered: 50 },
]);

describe("UtilityRecoveryCard", () => {
  it("leads with the range recovery and lists months and buildings", () => {
    render(<UtilityRecoveryCard byMonth={months} byProperty={buildings} periodLabel="Last 12 months" />);
    expect(screen.getByText(/\$200 of \$400/).parentElement).toHaveTextContent("50% recovered");
    expect(screen.getByText("Feb 26")).toBeInTheDocument();
    expect(screen.getByText("1 Example St")).toBeInTheDocument();
    expect(screen.getAllByText("Total")).toHaveLength(2);
  });

  it("shows no percentage for a month with no cost", () => {
    render(<UtilityRecoveryCard byMonth={months} byProperty={buildings} periodLabel="Last 12 months" />);
    expect(screen.getByText("Jan 26").closest("tr")).toHaveTextContent("n/a");
  });

  it("says so when the period has neither cost nor back-billing", () => {
    render(<UtilityRecoveryCard byMonth={withTotal([])} byProperty={withTotal([])} periodLabel="Last 12 months" />);
    expect(screen.getByText(/No water or sewer cost or back-billing/)).toBeInTheDocument();
  });
});
