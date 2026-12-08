import { describe, expect, it, vi } from "vitest";
import { appfolioOrigin, envCredentials, isSubdomain, loadCredentials, nextPageUrl, parseCredentials, saveCredentials } from "@/lib/appfolio-credentials";

const ENV = { APPFOLIO_DATABASE_SUBDOMAIN: "env-example", APPFOLIO_CLIENT_ID: "env-id", APPFOLIO_CLIENT_SECRET: "env-secret" };
const secret = (id: string) => JSON.stringify({ client_id: id, client_secret: `${id}-secret` });
const ONE = [{ id: "1", slug: "alpha" }];
const TWO = [...ONE, { id: "2", slug: "beta" }];

/** The two queries loadCredentials makes, with made-up rows keyed by organization id. */
function fakeDb(orgs: typeof ONE, saved: Record<string, { subdomain: string; decrypted_secret: string | null }> = {}) {
  return {
    query: vi.fn(async (sql: string, params: unknown[] = []) => ({
      rows: sql.includes("from app.orgs") ? orgs : [saved[params[0] as string]].filter(Boolean),
    })),
  };
}

describe("parseCredentials", () => {
  it("trims, and lowercases the subdomain", () => {
    expect(parseCredentials(" Example-1 ", " id ", " secret ")).toEqual({ subdomain: "example-1", clientId: "id", clientSecret: "secret" });
  });
  it.each(["", "a.b", "a/b", "a@b", "a:1", "a b", "-a", "a-", "a_b", "https://example", "a".repeat(64)])("refuses the subdomain %j", (bad) => {
    expect(isSubdomain(bad)).toBe(false);
    expect(parseCredentials(bad, "id", "secret")).toBeNull();
  });
  it.each([
    ["", "secret"], ["id", ""], ["i:d", "secret"], ["id", "se\ncret"], ["x".repeat(501), "secret"], [null, "secret"], ["id", undefined],
  ])("refuses the client %j / %j", (id, s) => {
    expect(parseCredentials("example", id, s)).toBeNull();
  });
  it("reads the environment variables", () => {
    expect(envCredentials(ENV)?.clientId).toBe("env-id");
    expect(envCredentials({})).toBeNull();
  });
});

describe("where credentials are sent", () => {
  it("is the account's own host", () => {
    expect(appfolioOrigin("example")).toBe("https://example.appfolio.com");
    expect(() => appfolioOrigin("evil.test/")).toThrow("invalid AppFolio subdomain");
  });
  it("follows a next page on the same account", () => {
    expect(nextPageUrl("https://example.appfolio.com/api/v2/reports?page=2", "example")).toBe("https://example.appfolio.com/api/v2/reports?page=2");
  });
  it("follows the relative path AppFolio actually sends", () => {
    expect(nextPageUrl("/api/v2/reports/general_ledger.json?metadata_id=abc&page=2", "example"))
      .toBe("https://example.appfolio.com/api/v2/reports/general_ledger.json?metadata_id=abc&page=2");
  });
  it.each(["https://other.appfolio.com/x", "http://example.appfolio.com/x", "https://example.appfolio.com.evil.test/x", "https://example.appfolio.com:8443/x", "//evil.test/x", "/\\evil.test/x"])(
    "refuses the next page %s", (next) => {
      expect(() => nextPageUrl(next, "example")).toThrow("outside this AppFolio account");
    });
});

describe("which credentials a script uses", () => {
  it("uses the named organization's saved ones, whatever the environment holds", async () => {
    const db = fakeDb(TWO, { "2": { subdomain: "beta-example", decrypted_secret: secret("beta") } });
    expect(await loadCredentials(db, "beta", ENV)).toEqual({
      orgId: "2", slug: "beta", source: "database",
      credentials: { subdomain: "beta-example", clientId: "beta", clientSecret: "beta-secret" },
    });
    expect(db.query).toHaveBeenLastCalledWith(expect.stringContaining("vault.decrypted_secrets"), ["2"]);
  });

  it("falls back to the environment with one organization and nothing saved", async () => {
    expect(await loadCredentials(fakeDb(ONE), undefined, ENV)).toMatchObject({ slug: "alpha", source: "environment", credentials: { clientId: "env-id" } });
  });

  it("never uses the environment with several organizations, even when another has saved ones", async () => {
    const db = fakeDb(TWO, { "2": { subdomain: "beta-example", decrypted_secret: secret("beta") } });
    await expect(loadCredentials(db, "alpha", ENV)).rejects.toThrow(/alpha has no saved AppFolio credentials.*several organizations.*set-appfolio alpha/);
  });

  it("asks which organization when there are several, and refuses an unknown one", async () => {
    await expect(loadCredentials(fakeDb(TWO), undefined, ENV)).rejects.toThrow("Pass --org <slug>: alpha, beta");
    await expect(loadCredentials(fakeDb(ONE), "gamma", ENV)).rejects.toThrow("Pass --org <slug>: alpha");
  });

  it("refuses with nothing saved and no usable environment", async () => {
    await expect(loadCredentials(fakeDb(ONE), undefined, {})).rejects.toThrow("environment variables are missing or invalid");
  });

  it.each([null, "not json FAKE-VALUE", "{}"])("refuses unreadable saved credentials (%j) instead of falling back, without quoting them", async (stored) => {
    const db = fakeDb(ONE, { "1": { subdomain: "alpha-example", decrypted_secret: stored } });
    const error = await loadCredentials(db, "alpha", ENV).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("cannot be read");
    expect((error as Error).message).not.toContain("FAKE-VALUE");
  });

  it("saves for one organization, with the values as parameters", async () => {
    const db = fakeDb(ONE);
    await saveCredentials(db, "1", { subdomain: "example", clientId: "id", clientSecret: "s" });
    expect(db.query.mock.calls).toEqual([
      ["select set_config('app.org_id', $1, false)", ["1"]],
      ["select app.set_appfolio_credentials($1, $2, $3)", ["example", "id", "s"]],
    ]);
  });
});

describe("a Vault key that does not match", () => {
  const failing = (message: string) => ({
    query: async (sql: string) => {
      if (sql.includes("from app.orgs")) return { rows: [{ id: "a", slug: "example" }] };
      throw new Error(message);
    },
  });

  it("says how to fix it", async () => {
    await expect(loadCredentials(failing("det_decrypt_by_id: invalid ciphertext"), "example", {})).rejects.toThrow("SUPABASE_DB_ROOT_KEY");
  });

  it("leaves other database errors alone", async () => {
    await expect(loadCredentials(failing("connection lost"), "example", {})).rejects.toThrow("connection lost");
  });
});
