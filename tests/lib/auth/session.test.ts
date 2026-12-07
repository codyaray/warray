import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const lookup = vi.fn();
const getClaims = vi.fn();
const assertEmailsAreConfirmed = vi.fn();
vi.mock("@/lib/db-core", () => ({ lookup: (...args: unknown[]) => lookup(...args) }));
vi.mock("@/lib/auth/server-client", () => ({ serverAuth: async () => ({ auth: { getClaims } }) }));
vi.mock("@/lib/auth/supabase", () => ({ assertEmailsAreConfirmed: () => assertEmailsAreConfirmed() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

const load = () => import("@/lib/auth/session");
const member = (role: string) => [{ org_id: "a", org_name: "Example A", role }];
const signedIn = (method = "otp") => getClaims.mockResolvedValue({ data: { claims: { email: "ada@example.com", amr: [{ method }] } } });

describe("session", () => {
  beforeEach(() => {
    vi.resetModules();
    lookup.mockReset();
    getClaims.mockReset().mockResolvedValue({ data: null });
    assertEmailsAreConfirmed.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("sends someone who is not signed in to the login page, without looking anything up", async () => {
    await expect((await load()).requireSession()).rejects.toThrow("redirect:/login");
    expect(lookup).not.toHaveBeenCalled();
  });

  it("gives the signed-in member only their permissions", async () => {
    signedIn();
    lookup.mockResolvedValue(member("leasing_agent"));
    const { requirePermission } = await load();
    await expect(requirePermission("financials.read")).rejects.toThrow("redirect:/no-access");
    expect(lookup).toHaveBeenCalledWith(expect.stringContaining("app.memberships_for($1)"), ["ada@example.com"]);
    await expect(requirePermission("dashboard.leasing_agent")).resolves.toMatchObject({ orgId: "a" });
  });

  it("ignores a password session for a member's address", async () => {
    signedIn("password");
    lookup.mockResolvedValue(member("admin"));
    await expect((await load()).requireSession()).rejects.toThrow("redirect:/login");
  });

  it("turns away someone signed in with no membership", async () => {
    signedIn();
    lookup.mockResolvedValue([]);
    await expect((await load()).requireSession()).rejects.toThrow("redirect:/no-access");
  });

  it("trusts nothing while addresses are not being confirmed", async () => {
    signedIn();
    assertEmailsAreConfirmed.mockRejectedValue(new Error("must require email confirmation"));
    await expect((await load()).getSession()).rejects.toThrow("email confirmation");
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("skips sign-in for the development user", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("REAM_DEV_USER_EMAIL", "ada@example.com");
    lookup.mockResolvedValue(member("admin"));
    expect((await (await load()).getSession())?.roles).toEqual(["admin"]);
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("lands a member on their own dashboard, and anyone else on no-access", async () => {
    const { landingFor } = await load();
    lookup.mockResolvedValue(member("accountant"));
    expect(await landingFor("ada@example.com")).toBe("/dashboard/accountant");
    lookup.mockResolvedValue([]);
    expect(await landingFor("bob@example.com")).toBe("/no-access");
  });
});
