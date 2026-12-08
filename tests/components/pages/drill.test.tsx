// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DrillPage from "@/app/drill/[chart]/page";
import type { Role } from "@/lib/auth/permissions";

const roles = vi.hoisted(() => ({ current: ["admin"] as Role[] }));
vi.mock("@/lib/auth/session", () => ({ requireSession: async () => ({ roles: roles.current }) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("not found"); },
  redirect: (to: string) => { throw new Error(`redirect ${to}`); },
  useRouter: () => ({ push: vi.fn() }), usePathname: () => "/drill/ledger-payments", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/scope", () => ({ getScope: async () => ({ label: "Example group", ids: null, isAll: true }), inScope: () => "true" }));
vi.mock("@/lib/db", () => ({
  query: async () => [{ property_name: "1 Example St", unit_name: "Unit 101", scheduled: 1000, paid: 2000, to_current: 1000, to_prior: 0, prepaid: 1000 }],
}));

const open = (chart: string, x?: string) => DrillPage({ params: Promise.resolve({ chart }), searchParams: Promise.resolve({ x }) });

beforeEach(() => { roles.current = ["admin"]; });

describe("drill page", () => {
  it("shows the building and unit behind a month's bar, linked to the unit's ledger", async () => {
    render(await open("ledger-payments", "2000-10"));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Where Oct 00's payments went");
    expect(screen.getByText("Total")).toBeInTheDocument();
    expect(screen.getByText("Unit 101")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toContain("/ledger/unit?unit=1%20Example%20St%7CUnit%20101");
  });

  it("is not found for an unknown chart or a malformed value", async () => {
    await expect(open("nope", "2000-10")).rejects.toThrow("not found");
    await expect(open("constructor", "2000-10")).rejects.toThrow("not found");
    await expect(open("ledger-payments", "soon")).rejects.toThrow("not found");
    await expect(open("ledger-payments")).rejects.toThrow("not found");
  });

  it("refuses a role that may not see that data", async () => {
    roles.current = ["leasing_agent"];
    await expect(open("ledger-payments", "2000-10")).rejects.toThrow("redirect /no-access");
    await expect(open("lease-ends", "2000-10")).resolves.toBeTruthy();
  });
});
