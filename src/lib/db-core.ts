import pg from "pg";

// numeric and bigint arrive as numbers: every value here fits in a double.
pg.types.setTypeParser(1700, (v) => Number(v));
pg.types.setTypeParser(20, (v) => Number(v));
// date columns stay as 'YYYY-MM-DD' strings so no timezone shifts them.
pg.types.setTypeParser(1082, (v) => v);

// The app never signs in as the database owner. Two restricted logins, shared by every organization:
//   APP_DATABASE_URL   ream_app: row-level security shows only the organization named in app.org_id, nothing when none
//   AUTH_DATABASE_URL  ream_auth: looks up memberships, and nothing else
// scripts/db-logins.ts sets both up. Exploration stage: LOCAL database only (refuses anything else).
type Kind = "read" | "write" | "auth";
const globalForPools = globalThis as unknown as { __pools?: Partial<Record<Kind, pg.Pool>>; __isolated?: Promise<void> };

const SETTINGS: Record<Kind, { variable: string; config: pg.PoolConfig }> = {
  read: { variable: "APP_DATABASE_URL", config: { max: 5, options: "-c default_transaction_read_only=on" } },
  write: { variable: "APP_DATABASE_URL", config: { max: 2 } },
  auth: { variable: "AUTH_DATABASE_URL", config: { max: 2, options: "-c default_transaction_read_only=on" } },
};

function pool(kind: Kind): pg.Pool {
  const pools = (globalForPools.__pools ??= {});
  if (!pools[kind]) {
    const { variable, config } = SETTINGS[kind];
    const url = process.env[variable] ?? "";
    if (!url) throw new Error(`${variable} is not set. Run: node --env-file=.env.local scripts/db-logins.ts`);
    if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
      throw new Error(`${variable} must point at the local database while REAM is in exploration mode.`);
    }
    pools[kind] = new pg.Pool({ connectionString: url, ...config });
  }
  return pools[kind];
}

async function transaction<T>(kind: "read" | "write", orgId: string | null, fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool(kind).connect();
  try {
    // Nested loops off: with row-level security the planner expects about one row from the ledger and JSON-backed views,
    // then loops over thousands (seconds per page instead of milliseconds).
    await client.query("begin; set local enable_nestloop = off");
    if (orgId !== null) await client.query("select set_config('app.org_id', $1, true)", [orgId]);
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Refuse to serve if the app is signed in as anything more powerful than ream_app (the owner's connection string put in
 * APP_DATABASE_URL would switch off isolation without any error), or while any view or table could mix organizations.
 */
function assertIsolated(): Promise<void> {
  globalForPools.__isolated ??= transaction("read", null, async (db) => {
    const login = await db.query<{ name: string; powerful: boolean }>(
      "select rolname as name, rolsuper or rolbypassrls or exists (select 1 from pg_auth_members m where m.member = r.oid) as powerful from pg_roles r where rolname = session_user",
    );
    if (login.rows[0]?.name !== "ream_app" || login.rows[0].powerful) throw new Error("APP_DATABASE_URL must sign in as ream_app, with no other powers.");
    const { rows } = await db.query<{ object: string; problem: string }>("select object, problem from app.tenancy_violations()");
    if (rows.length) throw new Error(`Organization isolation is broken: ${rows.map((r) => `${r.object} (${r.problem})`).join(", ")}`);
  }).catch((e) => {
    globalForPools.__isolated = undefined;
    throw e;
  });
  return globalForPools.__isolated;
}

/** One transaction as ream_app, limited to the given organization. */
export async function inOrg<T>(kind: "read" | "write", orgId: string, fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  await assertIsolated();
  return transaction(kind, orgId, fn);
}

/** A membership lookup, before any organization is chosen. Only for src/lib/auth/session.ts. */
export async function lookup<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool("auth").query<T>(sql, params)).rows;
}
