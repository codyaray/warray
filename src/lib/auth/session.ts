import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { devUser, emailFromClaims } from "@/lib/auth/identity";
import { can, homeFor, type Permission } from "@/lib/auth/permissions";
import { resolveSession, type Membership, type Session } from "@/lib/auth/resolve";
import { serverAuth } from "@/lib/auth/server-client";
import { ORG_COOKIE, VIEW_AS_COOKIE } from "@/lib/auth/session-cookies";
import { assertEmailsAreConfirmed } from "@/lib/auth/supabase";
import { lookup } from "@/lib/db-core";

/** The signed-in person's address, member or not. */
export const getEmail = cache(async (): Promise<string | null> => {
  const dev = devUser();
  if (dev) return dev;
  await assertEmailsAreConfirmed();
  const { data } = await (await serverAuth()).auth.getClaims(); // verifies the token; the cookie alone proves nothing
  return emailFromClaims(data?.claims);
});

/** Looked up on every request, so removing a member takes effect at once. */
export const membershipsFor = (email: string) =>
  lookup<Membership>("select org_id, org_name, role from app.memberships_for($1)", [email]);

export const getSession = cache(async (): Promise<Session | null> => {
  const email = await getEmail();
  if (!email) return null;
  const jar = await cookies();
  return resolveSession(await membershipsFor(email), jar.get(ORG_COOKIE)?.value, jar.get(VIEW_AS_COOKIE)?.value);
});

/** Where to send someone who has just signed in. */
export async function landingFor(email: string): Promise<string> {
  const wanted = (await cookies()).get(ORG_COOKIE)?.value;
  const session = resolveSession(await membershipsFor(email), wanted, undefined);
  return session ? homeFor(session.roles) : "/no-access";
}

export async function requireSession(): Promise<Session> {
  if (!(await getEmail())) redirect("/login");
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
