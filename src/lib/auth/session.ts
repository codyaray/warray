import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { can, type Permission } from "@/lib/auth/permissions";
import { resolveSession, type Membership, type Session } from "@/lib/auth/resolve";
import { ORG_COOKIE, VIEW_AS_COOKIE } from "@/lib/auth/session-cookies";
import { inOrg } from "@/lib/db-core";

// THERE IS NO SIGN-IN YET. This file is where it goes: replace `memberships()` with the signed-in user's rows. Until
// then the app is for the local operator only (db-core refuses a non-local database):
//   - REAM_DEV_USER_EMAIL set: act as that person, with their rows in app.memberships
//   - unset: admin of every organization
async function memberships(): Promise<Membership[]> {
  if (process.env.VERCEL) throw new Error("REAM has no sign-in yet and must not be deployed.");
  const email = process.env.REAM_DEV_USER_EMAIL;
  return inOrg("read", null, async (db) => {
    if (email) return (await db.query<Membership>("select org_id, org_name, role from app.memberships_for($1)", [email])).rows;
    return (await db.query<Membership>("select org_id, org_name, 'admin' as role from app.list_orgs()")).rows;
  });
}

export const getSession = cache(async (): Promise<Session | null> => {
  const jar = await cookies();
  return resolveSession(await memberships(), jar.get(ORG_COOKIE)?.value, jar.get(VIEW_AS_COOKIE)?.value);
});

export async function requireSession(): Promise<Session> {
  return (await getSession()) ?? redirect("/no-access");
}

/**
 * Call first in every page and server action (tests/lib/auth/guards.test.ts checks). Not in a layout: Next does not
 * re-run layouts on navigation, and a layout does not stop its pages from rendering.
 */
export async function requirePermission(permission: Permission): Promise<Session> {
  const session = await requireSession();
  if (!can(session.roles, permission)) redirect("/no-access");
  return session;
}
