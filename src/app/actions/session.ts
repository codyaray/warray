"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { homeFor, isRole } from "@/lib/auth/permissions";
import { serverAuth } from "@/lib/auth/server-client";
import { requireSession } from "@/lib/auth/session";
import { ORG_COOKIE, VIEW_AS_COOKIE } from "@/lib/auth/session-cookies";
import { SCOPE_COOKIE } from "@/lib/scope-cookie";

const OPTIONS = { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true } as const;

export async function switchOrg(orgId: string) {
  const session = await requireSession();
  if (!session.orgs.some((o) => o.id === orgId)) return;
  const jar = await cookies();
  jar.set(ORG_COOKIE, orgId, OPTIONS);
  jar.delete(SCOPE_COOKIE); // a property choice belongs to the organization left behind
  jar.delete(VIEW_AS_COOKIE);
  revalidatePath("/", "layout");
  redirect("/");
}

export async function viewAs(role: string) {
  const session = await requireSession();
  if (!session.canViewAs || !isRole(role)) return;
  const jar = await cookies();
  if (role === "admin") jar.delete(VIEW_AS_COOKIE);
  else jar.set(VIEW_AS_COOKIE, role, OPTIONS);
  revalidatePath("/", "layout");
  redirect(homeFor([role]));
}

export async function signOut() {
  await (await serverAuth()).auth.signOut({ scope: "local" }); // this browser only
  const jar = await cookies();
  for (const name of [ORG_COOKIE, VIEW_AS_COOKIE, SCOPE_COOKIE]) jar.delete(name);
  revalidatePath("/", "layout");
  redirect("/login");
}
