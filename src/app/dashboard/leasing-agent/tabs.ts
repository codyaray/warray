export const LA_BASE = "/dashboard/leasing-agent";
export const LA_TABS = [
  { id: "overview", label: "Overview" },
  { id: "funnel", label: "Funnel" },
  { id: "pipeline", label: "Leads & applications" },
  { id: "moves", label: "Moves & expirations" },
] as const;
export type LaTab = (typeof LA_TABS)[number]["id"];
