// The app's pages, grouped for the sidebar (same idea as Hedgie Hub's src/lib/site-pages.ts navGroups).
export interface NavItem { href: string; title: string; icon: string }
export interface NavGroup { name: string; collapsible?: boolean; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  {
    name: "Dashboards",
    items: [
      { href: "/", title: "Admin: all roles", icon: "🏠" },
      { href: "/dashboard/property-manager", title: "Property manager", icon: "🔧" },
      { href: "/dashboard/asset-manager", title: "Asset manager", icon: "📈" },
      { href: "/dashboard/accountant", title: "Accountant", icon: "🧾" },
      { href: "/dashboard/leasing-agent", title: "Leasing agent", icon: "🔑" },
    ],
  },
  {
    name: "Money",
    items: [
      { href: "/pnl", title: "Profit & loss", icon: "💵" },
      { href: "/cash", title: "Cash & reserves", icon: "🏦" },
      { href: "/cash-flow", title: "Cash flow", icon: "🌊" },
      { href: "/ledger", title: "Rent ledger", icon: "📒" },
      { href: "/costs", title: "Costs by type", icon: "🏷️" },
      { href: "/jobs", title: "Jobs", icon: "🛠️" },
    ],
  },
  {
    name: "Portfolio",
    items: [
      { href: "/portfolio", title: "Real estate owned", icon: "🏢" },
      { href: "/portfolio/returns", title: "Value & returns", icon: "💎" },
      { href: "/portfolio/debt", title: "Debt & refinancing", icon: "🔁" },
      { href: "/portfolio/tax", title: "Tax programs", icon: "🏛️" },
      { href: "/parking", title: "Parking & add-ons", icon: "🅿️" },
    ],
  },
  {
    name: "Insights",
    items: [
      { href: "/insights", title: "Expense increases", icon: "🔺" },
      { href: "/insights/maintenance", title: "Repeat maintenance", icon: "🛠️" },
      { href: "/insights/capex", title: "Repairs vs capex", icon: "🏗️" },
    ],
  },
  {
    name: "System",
    collapsible: true,
    items: [
      { href: "/data", title: "Data coverage", icon: "🗄️" },
      { href: "/inputs", title: "Inputs", icon: "✏️" },
    ],
  },
];
