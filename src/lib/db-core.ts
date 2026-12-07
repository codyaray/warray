import pg from "pg";

// numeric and bigint arrive as numbers: every value here fits in a double.
pg.types.setTypeParser(1700, (v) => Number(v));
pg.types.setTypeParser(20, (v) => Number(v));
// date columns stay as 'YYYY-MM-DD' strings so no timezone shifts them.
pg.types.setTypeParser(1082, (v) => v);

// Every statement the app runs goes through here, as the database role ream_app inside a transaction. That role cannot
// bypass row-level security, so it sees only the organization named in app.org_id, and nothing when none is named.
// Exploration stage: LOCAL database only (refuses anything else). Reads use a read-only pool.
const globalForPools = globalThis as unknown as { __pools?: Partial<Record<"read" | "write", pg.Pool>>; __isolated?: Promise<void> };

function pool(kind: "read" | "write"): pg.Pool {
  const pools = (globalForPools.__pools ??= {});
  if (!pools[kind]) {
    const url = process.env.DATABASE_URL ?? "";
    if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
      throw new Error("DATABASE_URL must point at the local database while REAM is in exploration mode.");
    }
    pools[kind] = new pg.Pool({ connectionString: url, ...(kind === "read" ? { max: 5, options: "-c default_transaction_read_only=on" } : { max: 2 }) });
  }
  return pools[kind];
}

async function transaction<T>(kind: "read" | "write", orgId: string | null, fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool(kind).connect();
  try {
    // Nested loops off: with row-level security the planner expects about one row from the ledger and JSON-backed views,
    // then loops over thousands (seconds per page instead of milliseconds).
    await client.query("begin; set local role ream_app; set local enable_nestloop = off");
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

/** Refuse to serve while any view or table could show one organization's rows to another (see the migration). */
function assertIsolated(): Promise<void> {
  globalForPools.__isolated ??= transaction("read", null, async (db) => {
    const { rows } = await db.query<{ object: string; problem: string }>("select object, problem from app.tenancy_violations()");
    if (rows.length) throw new Error(`Organization isolation is broken: ${rows.map((r) => `${r.object} (${r.problem})`).join(", ")}`);
  }).catch((e) => {
    globalForPools.__isolated = undefined;
    throw e;
  });
  return globalForPools.__isolated;
}

export async function inOrg<T>(kind: "read" | "write", orgId: string | null, fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  await assertIsolated();
  return transaction(kind, orgId, fn);
}
