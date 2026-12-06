import pg from "pg";

// numeric and bigint arrive as numbers: every value here fits in a double.
pg.types.setTypeParser(1700, (v) => Number(v));
pg.types.setTypeParser(20, (v) => Number(v));
// date columns stay as 'YYYY-MM-DD' strings so no timezone shifts them.
pg.types.setTypeParser(1082, (v) => v);

// One pool per server process. Exploration stage: the app connects as the table owner to the
// LOCAL database only (refuses anything else), and every transaction is read-only.
const globalForPool = globalThis as unknown as { __pool?: pg.Pool };

function pool(): pg.Pool {
  if (!globalForPool.__pool) {
    const url = process.env.DATABASE_URL ?? "";
    if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
      throw new Error("DATABASE_URL must point at the local database while REAM is in exploration mode.");
    }
    globalForPool.__pool = new pg.Pool({ connectionString: url, max: 5, options: "-c default_transaction_read_only=on" });
  }
  return globalForPool.__pool;
}

export async function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const res = await pool().query(sql, params);
  return res.rows as T[];
}
