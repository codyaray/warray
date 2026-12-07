// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScopePicker } from "@/components/ScopePicker";
import ShortcutsProvider from "@/components/shortcuts/ShortcutsProvider";

const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, refresh: nav.refresh }),
  usePathname: () => "/pnl",
  useSearchParams: () => new URLSearchParams(nav.query),
}));

const options = [
  { id: "grp:1", name: "Example Group", detail: "" },
  { id: "g:5@1", name: "Example Portfolio", detail: "" },
  { id: "p:7", name: "Example House", detail: "" },
];
const show = () => render(<ShortcutsProvider><ScopePicker options={options} selectedId="grp:1" defaultId="grp:1" /></ShortcutsProvider>);

describe("ScopePicker", () => {
  beforeEach(() => { nav.query = ""; nav.replace.mockClear(); nav.refresh.mockClear(); document.cookie = "ream_scope=; max-age=0"; });

  it("shows the drilled-in property, and clearing it drops it from the address", () => {
    nav.query = "e=p%3A7&g=utilities";
    show();
    expect(screen.getByText("Example House")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(document.cookie).toContain("ream_scope=grp%3A1");
    expect(nav.replace).toHaveBeenCalledWith("/pnl?g=utilities", { scroll: false });
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("names a portfolio drill-down, whose id has no property group", () => {
    nav.query = "e=g%3A5";
    show();
    expect(screen.getByText("Example Portfolio")).toBeInTheDocument();
  });
});
