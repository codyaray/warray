// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodPicker } from "@/components/PeriodPicker";
import { parsePeriod, periodOptions, rangeId } from "@/lib/period";

const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, refresh: nav.refresh }),
  usePathname: () => "/pnl",
  useSearchParams: () => new URLSearchParams(nav.query),
}));

const options = periodOptions(new Date(Date.UTC(2026, 2, 15)));
const open = () => fireEvent.click(screen.getByRole("button", { name: /^Reporting period:/ }));

describe("PeriodPicker", () => {
  beforeEach(() => { nav.query = ""; nav.replace.mockClear(); nav.refresh.mockClear(); document.cookie = "ream_period=; max-age=0"; });

  it("lists each choice once", () => {
    expect(new Set(options.map((o) => o.id)).size).toBe(options.length);
  });

  it("saves the pick and refreshes", () => {
    render(<PeriodPicker options={options} selectedId="t12" firstMonth="2021-10" />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Year to date" }));
    expect(document.cookie).toContain("ream_period=ytd");
    expect(nav.refresh).toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the period from the address, and drops it when another is picked", () => {
    nav.query = "e=p%3A1&period=m%3A2026-01";
    render(<PeriodPicker options={options} selectedId="t12" firstMonth="2021-10" />);
    expect(screen.getByRole("button", { name: "Reporting period: Jan 2026" })).toBeInTheDocument();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Last month" }));
    expect(nav.replace).toHaveBeenCalledWith("/pnl?e=p%3A1", { scroll: false });
  });

  it("closes on Escape", () => {
    render(<PeriodPicker options={options} selectedId="t12" firstMonth="2021-10" />);
    open();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("picks a custom range of months, in either order, back to the first month with data", () => {
    render(<PeriodPicker options={options} selectedId="t12" firstMonth="2021-10" />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Custom range…" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous year" }));
    expect(screen.getByRole("button", { name: "Mar 2025" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Aug 2025" }));
    fireEvent.click(screen.getByRole("button", { name: "Mar 2025" }));
    expect(document.cookie).toContain(`ream_period=${encodeURIComponent("r:2025-03:2025-08")}`);
  });

  it("does not offer months before the data or after the last closed month", () => {
    render(<PeriodPicker options={options} selectedId="t12" firstMonth="2026-02" />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Custom range…" }));
    expect(screen.getByRole("button", { name: "Jan 2026" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Feb 2026" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Mar 2026" })).toBeDisabled();
  });
});

describe("custom range period", () => {
  it("covers both end months", () => {
    expect(parsePeriod("r:2024-11:2025-02")).toMatchObject({ label: "Nov 2024 – Feb 2025", from: "2024-11-01", to: "2025-03-01", months: 4 });
  });
  it("reads one month as that month, and ignores a month that does not exist", () => {
    expect(rangeId("2025-04", "2025-04")).toBe("m:2025-04");
    expect(parsePeriod("r:2025-13:2025-14").id).toBe("t12");
  });
});
