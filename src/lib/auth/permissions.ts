// Who may see and change what. Roles are bundles of permissions; the draft matrix is in docs/ARCHITECTURE_PROPOSAL.md
// section 9. Pages and server actions ask for a permission, never for a role, so the matrix changes in one place.

export const ROLES = ["admin", "property_manager", "asset_manager", "accountant", "leasing_agent"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  property_manager: "Property manager",
  asset_manager: "Asset manager",
  accountant: "Accountant",
  leasing_agent: "Leasing agent",
};

// The roles listed hold the permission. Admin holds every permission and is not listed.
const GRANTS = {
  "overview.read": [],
  "dashboard.property_manager": ["property_manager"],
  "dashboard.asset_manager": ["asset_manager"],
  "dashboard.accountant": ["accountant"],
  "dashboard.leasing_agent": ["leasing_agent"],
  "rent.read": ["property_manager", "asset_manager", "accountant"], // rent roll, delinquency, tenant ledger
  "maintenance.read": ["property_manager", "asset_manager", "accountant"], // work orders, turns, jobs and their bills
  "maintenance.write": ["property_manager", "asset_manager"],
  "financials.read": ["asset_manager", "accountant"], // ledger, P&L, cash, payables
  "cost_rules.write": ["asset_manager", "accountant"],
  "investments.read": ["asset_manager"], // value, debt, equity, returns
  "investments.write": ["asset_manager"],
  // The owner view names residents and shows cash for every building, and there are no per-building grants yet.
  "owner.read": ["asset_manager"],
  "owner.write": ["asset_manager"],
  "data.read": [], // what has been imported
  "data.import": [], // pull the latest from AppFolio
  "org.manage": [], // organization name, members and roles
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof GRANTS;

export const isRole = (v: unknown): v is Role => (ROLES as readonly unknown[]).includes(v);

/** A person with several roles holds the union of their permissions. */
export function can(roles: readonly Role[], permission: Permission): boolean {
  return roles.includes("admin") || roles.some((r) => (GRANTS[permission] as readonly Role[]).includes(r));
}

const HOMES: [Permission, string][] = [
  ["overview.read", "/"],
  ["dashboard.asset_manager", "/dashboard/asset-manager"],
  ["dashboard.property_manager", "/dashboard/property-manager"],
  ["dashboard.accountant", "/dashboard/accountant"],
  ["dashboard.leasing_agent", "/dashboard/leasing-agent"],
];

/** Where someone with these roles lands. */
export const homeFor = (roles: readonly Role[]): string => HOMES.find(([p]) => can(roles, p))?.[1] ?? "/no-access";
