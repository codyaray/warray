import pg from "pg";

// A second, writable connection used only by the inputs form (app.property_inputs, app.settings).
// Everything else reads through the read-only pool in db.ts. Local database only, like the rest.
const globalForPool = globalThis as unknown as { __writePool?: pg.Pool };

export function writePool(): pg.Pool {
  if (!globalForPool.__writePool) {
    const url = process.env.DATABASE_URL ?? "";
    if (!/@(127\.0\.0\.1|localhost)[:/]/.test(url)) throw new Error("DATABASE_URL must point at the local database while REAM is in exploration mode.");
    globalForPool.__writePool = new pg.Pool({ connectionString: url, max: 2 });
  }
  return globalForPool.__writePool;
}
