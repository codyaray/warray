// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppFolioSettingsPage from "@/app/settings/appfolio/page";

const { query, requirePermission } = vi.hoisted(() => ({ query: vi.fn(), requirePermission: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requirePermission }));
vi.mock("@/lib/db", () => ({ query }));
vi.mock("@/app/settings/appfolio/actions", () => ({ saveAppFolioCredentials: vi.fn() }));

const show = async (result?: string) => render(await AppFolioSettingsPage({ searchParams: Promise.resolve({ result }) }));
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe("AppFolio credentials page", () => {
  beforeEach(() => {
    requirePermission.mockReset().mockResolvedValue({ orgName: "Example Org" });
    query.mockReset().mockResolvedValue([]);
  });

  it("asks for credentials when none are saved", async () => {
    await show();
    expect(requirePermission).toHaveBeenCalledWith("org.manage");
    expect(screen.getByText("None saved yet.")).toBeInTheDocument();
    expect(input("Subdomain").value).toBe("");
  });

  it("says what is saved, and never fills in the client id or secret", async () => {
    query.mockResolvedValue([{ subdomain: "example", saved_on: "2000-01-02 03:04" }]);
    await show("saved");
    expect(screen.getByText("example.appfolio.com")).toBeInTheDocument();
    expect(screen.getByText(/2000-01-02 03:04 UTC/)).toBeInTheDocument();
    expect(screen.getByText("Saved.")).toBeInTheDocument();
    expect(input("Subdomain").value).toBe("example");
    for (const label of ["Client id", "Client secret"]) {
      expect(input(label).type).toBe("password");
      expect(input(label).value).toBe("");
    }
  });

  it("explains a refused save", async () => {
    await show("invalid");
    expect(screen.getByText("Not saved.")).toBeInTheDocument();
  });

  it("reads nothing for someone who may not manage the organization", async () => {
    requirePermission.mockRejectedValue(new Error("redirect:/no-access"));
    await expect(show()).rejects.toThrow("redirect:/no-access");
    expect(query).not.toHaveBeenCalled();
  });
});
