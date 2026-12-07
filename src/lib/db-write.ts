import type pg from "pg";
import { requirePermission } from "@/lib/auth/session";
import type { Permission } from "@/lib/auth/permissions";
import { inOrg } from "@/lib/db-core";

/**
 * Change data in the current organization, in one transaction, after checking the person may. The only way to write:
 * everything else reads through the read-only pool in db.ts.
 */
export async function write<T>(permission: Permission, fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const { orgId } = await requirePermission(permission);
  return inOrg("write", orgId, fn);
}
