// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodPicker } from "@/components/PeriodPicker";
import { periodOptions } from "@/lib/period";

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
    render(<PeriodPicker options={options} selectedId="t12" />);
    open();
    fireEvent.click(screen.getByRole("button", { name: "Year to date" }));
    expect(document.cookie).toContain("ream_period=ytd");
    expect(nav.refresh).toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the period from the address, and drops it when another is picked", () => {
    nav.query = "e=p%3A1&period=m%3A2026-01";
    render(<PeriodPicker options={options} selectedId="t12" />);
    expect(screen.getByRole("button", { name: "Reporting period: Jan 2026" })).toBeInTheDocument();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Last month" }));
    expect(nav.replace).toHaveBeenCalledWith("/pnl?e=p%3A1", { scroll: false });
  });

  it("closes on Escape", () => {
    render(<PeriodPicker options={options} selectedId="t12" />);
    open();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
