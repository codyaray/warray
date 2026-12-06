// Run one read-only SQL statement against the local database and print a compact table.
//   node --env-file=.env.local scripts/q.ts "select ..."
import pg from "pg";

const sql = process.argv[2];
if (!sql) throw new Error("usage: q.ts <sql>");
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? "")) throw new Error("local database only");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
await db.query("set default_transaction_read_only = on");
const r = await db.query(sql);
console.table(r.rows);
await db.end();
