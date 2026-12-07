"use client";

import { switchOrg, viewAs } from "@/app/actions/session";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/auth/permissions";

const SELECT = "rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm px-2 py-1 max-w-40";

/** Header controls: which organization is shown (when there is more than one), and the role an admin is viewing as. */
export function SessionSwitcher({ orgs, orgId, viewingAs, canViewAs }: { orgs: { id: string; name: string }[]; orgId: string; viewingAs: Role | null; canViewAs: boolean }) {
  return (
    <>
      {orgs.length > 1 && (
        <select aria-label="Organization" className={SELECT} value={orgId} onChange={(e) => void switchOrg(e.target.value)}>
          {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      )}
      {canViewAs && (
        <label className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="hidden sm:inline whitespace-nowrap">Viewing as</span>
          <select aria-label="Viewing as" className={`${SELECT} text-slate-900 dark:text-slate-100`} value={viewingAs ?? "admin"} onChange={(e) => void viewAs(e.target.value)}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </label>
      )}
    </>
  );
}
