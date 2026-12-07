// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.fn((..._args: unknown[]) => ({}));
vi.mock("@supabase/ssr", () => ({ createServerClient: (...args: unknown[]) => createServerClient(...args) }));

const load = () => import("@/lib/auth/supabase");
const settings = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }));

describe("sign-in client", () => {
  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as { __emailConfirmations?: unknown }).__emailConfirmations;
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("keeps the session out of reach of page scripts", async () => {
    (await load()).authClient({ getAll: () => [] });
    expect(createServerClient.mock.calls[0][2]).toMatchObject({ cookieOptions: { httpOnly: true, sameSite: "lax" } });
  });

  it("says how to fix a missing setting", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const { authConfig } = await load();
    expect(() => authConfig()).toThrow("db-logins.ts");
  });

  it("accepts a project that confirms addresses, and asks once", async () => {
    const fetched = settings({ mailer_autoconfirm: false });
    vi.stubGlobal("fetch", fetched);
    const { assertEmailsAreConfirmed } = await load();
    await assertEmailsAreConfirmed();
    await assertEmailsAreConfirmed();
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["confirms automatically", settings({ mailer_autoconfirm: true })],
    ["does not say", settings({})],
    ["cannot be asked", settings(null, false)],
  ])("refuses a project that %s, and asks again next time", async (_, fetched) => {
    vi.stubGlobal("fetch", fetched);
    const { assertEmailsAreConfirmed } = await load();
    await expect(assertEmailsAreConfirmed()).rejects.toThrow("email confirmation");
    await expect(assertEmailsAreConfirmed()).rejects.toThrow("email confirmation");
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it("has confirmation switched on for the local stack", () => {
    const toml = readFileSync(path.resolve(import.meta.dirname, "../../../supabase/config.toml"), "utf8");
    expect(toml.split("[auth.email]")[1].split("\n[")[0]).toMatch(/^enable_confirmations = true$/m);
  });
});
