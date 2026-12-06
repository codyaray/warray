export const PM_BASE = "/dashboard/property-manager";
export const PM_TABS = [
  { id: "overview", label: "Overview" },
  { id: "rent", label: "Rent & delinquency" },
  { id: "maintenance", label: "Maintenance & turns" },
  { id: "leases", label: "Leases & properties" },
] as const;
export type PmTab = (typeof PM_TABS)[number]["id"];
