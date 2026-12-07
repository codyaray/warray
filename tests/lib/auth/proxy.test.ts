// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Cookies = { setAll: (all: { name: string; value: string; options: object }[], headers: Record<string, string>) => void };
let claims: Record<string, unknown> | undefined;
let refresh = false;
vi.mock("@/lib/auth/supabase", () => ({
  authClient: (cookies: Cookies) => ({
    auth: {
      getClaims: async () => {
        if (refresh) cookies.setAll([{ name: "sb-token", value: "new", options: {} }], { "Cache-Control": "private, no-store" });
        return { data: claims ? { claims } : null };
      },
    },
  }),
}));

const visit = async (path: string) => (await import("@/proxy")).proxy(new NextRequest(`http://127.0.0.1:3100${path}`));

describe("proxy", () => {
  beforeEach(() => { claims = undefined; refresh = false; });
  afterEach(() => vi.unstubAllEnvs());

  it("sends a visitor who is not signed in to /login", async () => {
    const response = await visit("/ledger");
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/login");
  });

  it.each(["/login", "/auth/confirm"])("lets them open %s", async (path) => {
    expect((await visit(path)).headers.get("location")).toBeNull();
  });

  it("lets a signed-in person through, saving a refreshed session", async () => {
    claims = { email: "ada@example.com", amr: [{ method: "otp" }] };
    refresh = true;
    const response = await visit("/ledger");
    expect(response.headers.get("location")).toBeNull();
    expect(response.cookies.get("sb-token")?.value).toBe("new");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it("keeps cookie changes on the redirect, so a dead session is cleared", async () => {
    refresh = true;
    expect((await visit("/ledger")).cookies.get("sb-token")?.value).toBe("new");
  });

  it("stays out of the way for the development user", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("REAM_DEV_USER_EMAIL", "ada@example.com");
    expect((await visit("/ledger")).headers.get("location")).toBeNull();
  });
});
