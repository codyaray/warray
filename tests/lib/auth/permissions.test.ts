import { describe, expect, it } from "vitest";
import { can, homeFor, ROLES, type Role } from "@/lib/auth/permissions";
import { resolveSession } from "@/lib/auth/resolve";
import { navFor } from "@/lib/site-pages";

const hrefs = (roles: Role[]) => navFor(roles).flatMap((g) => g.items.map((i) => i.href));

describe("permissions", () => {
  it("keeps money away from property managers and leasing agents", () => {
    for (const role of ["property_manager", "leasing_agent"] as const) {
      expect(can([role], "financials.read")).toBe(false);
      expect(can([role], "investments.read")).toBe(false);
    }
    expect(can(["leasing_agent"], "rent.read")).toBe(false);
    expect(can(["accountant"], "investments.read")).toBe(false);
  });

  it("lets only admins manage members", () => {
    for (const role of ROLES) expect(can([role], "org.manage")).toBe(role === "admin");
    for (const role of ROLES) expect(can([role], "data.import")).toBe(role === "admin");
  });

  it("shows the account mapping to admins only", () => {
    for (const role of ROLES) expect(hrefs([role]).includes("/settings/accounts")).toBe(role === "admin");
  });

  it("gives someone with two roles the union", () => {
    expect(can(["leasing_agent", "accountant"], "financials.read")).toBe(true);
    expect(can(["leasing_agent", "accountant"], "dashboard.leasing_agent")).toBe(true);
  });

  it("lands every role on a page it can open, and nobody without a role", () => {
    for (const role of ROLES) expect(hrefs([role])).toContain(homeFor([role]));
    expect(homeFor([])).toBe("/no-access");
    expect(hrefs([])).toEqual([]);
  });

  it("shows a leasing agent only their dashboard", () => {
    expect(hrefs(["leasing_agent"])).toEqual(["/dashboard/leasing-agent"]);
  });
});

describe("resolveSession", () => {
  const memberships = [
    { org_id: "a", org_name: "Example A", role: "accountant" },
    { org_id: "b", org_name: "Example B", role: "admin" },
  ];

  it("takes roles only from the chosen organization", () => {
    expect(resolveSession(memberships, "a", undefined)?.roles).toEqual(["accountant"]);
    expect(resolveSession(memberships, "b", undefined)?.roles).toEqual(["admin"]);
  });

  it("ignores an organization the person does not belong to", () => {
    expect(resolveSession(memberships, "someone-else", undefined)?.orgId).toBe("a");
  });

  it("never lets a cookie add access", () => {
    expect(resolveSession(memberships, "a", "asset_manager")?.roles).toEqual(["accountant"]);
    expect(resolveSession(memberships, "b", "leasing_agent")?.roles).toEqual(["leasing_agent"]);
  });

  it("is null without a membership", () => {
    expect(resolveSession([], undefined, undefined)).toBeNull();
  });
});
