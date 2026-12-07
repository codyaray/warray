import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for pg that records what is run and on which connection string.
const log: { url: string; sql: string }[] = [];
let login = { name: "ream_app", powerful: false };
let violations: { object: string; problem: string }[] = [];

vi.mock("pg", () => {
  class Pool {
    url: string;
    constructor(config: { connectionString: string }) { this.url = config.connectionString; }
    query = async (sql: string) => {
      log.push({ url: this.url, sql });
      if (sql.includes("from pg_roles")) return { rows: [login] };
      if (sql.includes("tenancy_violations")) return { rows: violations };
      return { rows: [{ ok: 1 }] };
    };
    connect = async () => ({ query: this.query, release: () => {} });
  }
  return { default: { Pool, types: { setTypeParser: () => {} } } };
});

const APP = "postgres://ream_app:x@127.0.0.1:1/db";
const AUTH = "postgres://ream_auth:x@127.0.0.1:1/db";

describe("db-core", () => {
  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as { __pools?: unknown }).__pools;
    delete (globalThis as { __isolated?: unknown }).__isolated;
    log.length = 0;
    login = { name: "ream_app", powerful: false };
    violations = [];
    vi.stubEnv("APP_DATABASE_URL", APP);
    vi.stubEnv("AUTH_DATABASE_URL", AUTH);
  });
  afterEach(() => vi.unstubAllEnvs());

  const run = async () => (await import("@/lib/db-core")).inOrg("read", "org-1", async (db) => (await db.query("select 1")).rows);

  it("runs on the app login, inside the organization, without switching role", async () => {
    await expect(run()).resolves.toEqual([{ ok: 1 }]);
    expect(new Set(log.map((l) => l.url))).toEqual(new Set([APP]));
    expect(log.some((l) => l.sql.includes("set_config('app.org_id'"))).toBe(true);
    expect(log.some((l) => /set (local )?role/i.test(l.sql))).toBe(false);
  });

  it("looks memberships up on the other login", async () => {
    await (await import("@/lib/db-core")).lookup("select * from app.memberships_for('ada@example.com')");
    expect(log.map((l) => l.url)).toEqual([AUTH]);
  });

  it.each([{ name: "postgres", powerful: true }, { name: "ream_app", powerful: true }, { name: "someone", powerful: false }])(
    "refuses to serve when signed in as %o",
    async (who) => {
      login = who;
      await expect(run()).rejects.toThrow("must sign in as ream_app");
      expect(log.some((l) => l.sql === "select 1")).toBe(false);
    },
  );

  it("refuses to serve while a view could mix organizations", async () => {
    violations = [{ object: "silver.x", problem: "no org_id column" }];
    await expect(run()).rejects.toThrow("silver.x (no org_id column)");
  });

  it("says what to run when a login is not set up, and refuses a remote database", async () => {
    vi.stubEnv("APP_DATABASE_URL", "");
    await expect(run()).rejects.toThrow("scripts/db-logins.ts");
    vi.stubEnv("AUTH_DATABASE_URL", "postgres://u:p@db.example.com:5432/db");
    await expect((await import("@/lib/db-core")).lookup("select 1")).rejects.toThrow("local database");
  });
});
