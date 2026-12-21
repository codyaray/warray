// The app's pages, grouped for the sidebar (same idea as Hedgie Hub's src/lib/site-pages.ts navGroups).
import { can, type Permission, type Role } from "@/lib/auth/permissions";

export interface NavItem { href: string; title: string; icon: string; permission: Permission }
export interface NavGroup { name: string; collapsible?: boolean; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  {
    name: "Dashboards",
    items: [
      { href: "/", title: "Admin: all roles", icon: "🏠", permission: "overview.read" },
      { href: "/dashboard/property-manager", title: "Property manager", icon: "🔧", permission: "dashboard.property_manager" },
      { href: "/dashboard/asset-manager", title: "Asset manager", icon: "📈", permission: "dashboard.asset_manager" },
      { href: "/dashboard/accountant", title: "Accountant", icon: "🧾", permission: "dashboard.accountant" },
      { href: "/dashboard/leasing-agent", title: "Leasing agent", icon: "🔑", permission: "dashboard.leasing_agent" },
      { href: "/owner", title: "Owner view", icon: "🤝", permission: "owner.read" },
    ],
  },
  {
    name: "Money",
    items: [
      { href: "/pnl", title: "Profit & loss", icon: "💵", permission: "financials.read" },
      { href: "/cash", title: "Cash & reserves", icon: "🏦", permission: "financials.read" },
      { href: "/cash-flow", title: "Cash flow", icon: "🌊", permission: "financials.read" },
      { href: "/rent-roll", title: "Rent roll & add-ons", icon: "📋", permission: "rent.read" },
      { href: "/ledger", title: "Rent ledger", icon: "📒", permission: "rent.read" },
      { href: "/costs", title: "Costs by type", icon: "🏷️", permission: "financials.read" },
      { href: "/jobs", title: "Jobs", icon: "🛠️", permission: "maintenance.read" },
    ],
  },
  {
    name: "Portfolio",
    items: [
      { href: "/portfolio", title: "Real estate owned", icon: "🏢", permission: "investments.read" },
      { href: "/portfolio/returns", title: "Value & returns", icon: "💎", permission: "investments.read" },
      { href: "/portfolio/debt", title: "Debt & refinancing", icon: "🔁", permission: "investments.read" },
      { href: "/portfolio/tax", title: "Tax programs", icon: "🏛️", permission: "investments.read" },
      { href: "/parking", title: "Parking & add-ons", icon: "🅿️", permission: "rent.read" },
    ],
  },
  {
    name: "Insights",
    items: [
      { href: "/insights", title: "Expense increases", icon: "🔺", permission: "financials.read" },
      { href: "/insights/maintenance", title: "Repeat maintenance", icon: "🛠️", permission: "maintenance.read" },
      { href: "/insights/capex", title: "Repairs vs capex", icon: "🏗️", permission: "financials.read" },
    ],
  },
  {
    name: "System",
    collapsible: true,
    items: [
      { href: "/data", title: "Data coverage", icon: "🗄️", permission: "data.read" },
      { href: "/data/import", title: "Import data", icon: "⬇️", permission: "data.import" },
      { href: "/inputs", title: "Inputs", icon: "✏️", permission: "investments.write" },
      { href: "/settings", title: "Settings", icon: "⚙️", permission: "org.manage" },
      { href: "/settings/accounts", title: "Account mapping", icon: "🗂️", permission: "org.manage" },
    ],
  },
];

/** The sidebar for someone with these roles: only pages they can open, and no empty groups. */
export const navFor = (roles: readonly Role[]): NavGroup[] =>
  NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => can(roles, i.permission)) })).filter((g) => g.items.length);
