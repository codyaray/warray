export const AM_BASE = "/dashboard/asset-manager";
export const AM_TABS = [
  { id: "overview", label: "Overview" },
  { id: "income", label: "Income & NOI" },
  { id: "debt", label: "Debt & cash flow" },
  { id: "budget", label: "Budget" },
  { id: "properties", label: "Properties" },
] as const;
export type AmTab = (typeof AM_TABS)[number]["id"];
