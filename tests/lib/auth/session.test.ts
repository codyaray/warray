import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lookup = vi.fn();
vi.mock("@/lib/db-core", () => ({ lookup: (...args: unknown[]) => lookup(...args) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

const load = () => import("@/lib/auth/session");
const member = (role: string) => [{ org_id: "a", org_name: "Example A", role }];

describe("session", () => {
  beforeEach(() => { vi.resetModules(); lookup.mockReset(); });
  afterEach(() => vi.unstubAllEnvs());

  it("makes the local operator admin of every organization", async () => {
    lookup.mockResolvedValue(member("admin"));
    expect((await (await load()).getSession())?.roles).toEqual(["admin"]);
    expect(lookup.mock.calls[0][0]).toContain("app.list_orgs()");
  });

  it("acts as the named member, with only their permissions", async () => {
    vi.stubEnv("REAM_DEV_USER_EMAIL", "ada@example.com");
    lookup.mockResolvedValue(member("leasing_agent"));
    const { requirePermission } = await load();
    expect(lookup).not.toHaveBeenCalled();
    await expect(requirePermission("financials.read")).rejects.toThrow("redirect:/no-access");
    expect(lookup).toHaveBeenCalledWith(expect.stringContaining("app.memberships_for($1)"), ["ada@example.com"]);
    await expect(requirePermission("dashboard.leasing_agent")).resolves.toMatchObject({ orgId: "a" });
  });

  it("turns away someone with no membership", async () => {
    lookup.mockResolvedValue([]);
    await expect((await load()).requireSession()).rejects.toThrow("redirect:/no-access");
  });

  it("refuses to run on a deployment", async () => {
    vi.stubEnv("VERCEL", "1");
    await expect((await load()).getSession()).rejects.toThrow("must not be deployed");
  });
});
