import { requireSession } from "@/lib/auth/session";
import { inOrg } from "@/lib/db-core";

/** Read from the signed-in person's current organization. */
export async function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const { orgId } = await requireSession();
  return inOrg("read", orgId, async (db) => (await db.query(sql, params)).rows as T[]);
}
