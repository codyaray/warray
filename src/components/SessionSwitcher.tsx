"use client";

import { switchOrg, viewAs } from "@/app/actions/session";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/auth/permissions";

const SELECT = "rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm px-2 py-1 max-w-40";

/** Header controls: which organization is shown (when there is more than one), and an admin's "view as" role. */
export function SessionSwitcher({ orgs, orgId, viewingAs, canViewAs }: { orgs: { id: string; name: string }[]; orgId: string; viewingAs: Role | null; canViewAs: boolean }) {
  return (
    <>
      {orgs.length > 1 && (
        <select aria-label="Organization" className={SELECT} value={orgId} onChange={(e) => void switchOrg(e.target.value)}>
          {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      )}
      {canViewAs && (
        <select aria-label="View as role" className={SELECT} value={viewingAs ?? "admin"} onChange={(e) => void viewAs(e.target.value)}>
          {ROLES.map((r) => <option key={r} value={r}>{r === "admin" ? ROLE_LABELS.admin : `View as ${ROLE_LABELS[r].toLowerCase()}`}</option>)}
        </select>
      )}
    </>
  );
}
