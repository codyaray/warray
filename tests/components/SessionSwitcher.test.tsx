// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SessionSwitcher } from "@/components/SessionSwitcher";
import { switchOrg, viewAs } from "@/app/actions/session";

vi.mock("@/app/actions/session", () => ({ switchOrg: vi.fn(), viewAs: vi.fn() }));
const one = [{ id: "a", name: "Example A" }];
const two = [...one, { id: "b", name: "Example B" }];

describe("SessionSwitcher", () => {
  it("labels the role menu and switches role", () => {
    render(<SessionSwitcher orgs={one} orgId="a" viewingAs={null} canViewAs />);
    expect(screen.getByText("Viewing as")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Organization" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Viewing as" }), { target: { value: "accountant" } });
    expect(viewAs).toHaveBeenCalledWith("accountant");
  });

  it("offers the organization menu only with more than one", () => {
    render(<SessionSwitcher orgs={two} orgId="a" viewingAs={null} canViewAs={false} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Organization" }), { target: { value: "b" } });
    expect(switchOrg).toHaveBeenCalledWith("b");
    expect(screen.queryByText("Viewing as")).not.toBeInTheDocument();
  });
});
