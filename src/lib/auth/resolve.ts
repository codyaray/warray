import { isRole, type Role } from "@/lib/auth/permissions";

export interface Membership { org_id: string; org_name: string; role: string }

export interface Session {
  orgId: string;
  orgName: string;
  /** The organizations this person can switch between. */
  orgs: { id: string; name: string }[];
  /** What the person may do right now. */
  roles: Role[];
  /** An admin looking at the app as another role. */
  viewingAs: Role | null;
  canViewAs: boolean;
}

/** Pick the organization and roles from a person's memberships and their two preference cookies. */
export function resolveSession(memberships: Membership[], wantedOrg: string | undefined, viewAs: string | undefined): Session | null {
  const orgs = [...new Map(memberships.map((m) => [m.org_id, { id: m.org_id, name: m.org_name }])).values()];
  if (!orgs.length) return null;
  const org = orgs.find((o) => o.id === wantedOrg) ?? orgs[0];
  const held = memberships.filter((m) => m.org_id === org.id).map((m) => m.role).filter(isRole);
  if (!held.length) return null;
  // Cookies come from the browser: viewing as another role is honoured only for an admin, so it can only narrow access.
  const canViewAs = held.includes("admin");
  const viewingAs = canViewAs && isRole(viewAs) && viewAs !== "admin" ? viewAs : null;
  return { orgId: org.id, orgName: org.name, orgs, roles: viewingAs ? [viewingAs] : held, viewingAs, canViewAs };
}
