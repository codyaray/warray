/** The advisory lock an import holds for as long as it runs (scripts/import-plan.ts takes it). */
export const IMPORT_LOCK_KEY = "ream:appfolio-import";

interface Db {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

/**
 * Whether an import holds the lock right now. Takes the lock and gives it straight back in one statement, so the
 * connection it ran on keeps nothing.
 */
export async function importIsRunning(db: Db): Promise<boolean> {
  const { rows } = await db.query(
    `select not got as running, case when got then pg_advisory_unlock(hashtext($1)) end
     from (select pg_try_advisory_lock(hashtext($1)) as got offset 0) t`,
    [IMPORT_LOCK_KEY],
  );
  return rows[0].running === true;
}
