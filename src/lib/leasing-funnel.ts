// The leasing funnel's wording. The counts come from `gold.leasing_funnel` (docs/METRICS.md).

export interface FunnelUnit {
  property_name: string;
  unit_name: string;
  rent_roll_status: string;
  advertised_rent: number;
  days_vacant: number | null;
  posted_to_website: boolean;
  posted_to_internet: boolean;
  leads: number;
  showings: number;
  showings_completed: number;
  showings_canceled: number;
  /** ISO timestamps in UTC. */
  last_showing_at: string | null;
  next_showing_at: string | null;
  applications: number;
  applications_open: number;
  applications_screened: number;
  applications_approved: number;
  /** AppFolio's status of the newest application that is still open. */
  open_status: string | null;
}

export function listedOn(u: Pick<FunnelUnit, "posted_to_website" | "posted_to_internet">): string {
  if (u.posted_to_website && u.posted_to_internet) return "Website + internet";
  if (u.posted_to_website) return "Website";
  return u.posted_to_internet ? "Internet" : "No";
}

/** The furthest point this unit has reached. */
export function stage(u: FunnelUnit): string {
  if (u.applications_approved) return "Application approved";
  if (u.applications_open) return `Application: ${u.open_status ?? "open"}`;
  if (u.applications) return "All applications closed";
  if (u.showings || u.next_showing_at) return "Showing";
  if (u.leads) return "Leads";
  return listedOn(u) === "No" ? "Not listed" : "Listed, no leads";
}

export function funnelTotals(units: FunnelUnit[]) {
  const sum = (f: (u: FunnelUnit) => number) => units.reduce((s, u) => s + f(u), 0);
  return {
    units: units.length,
    listed: units.filter((u) => listedOn(u) !== "No").length,
    leads: sum((u) => u.leads),
    showings: sum((u) => u.showings),
    canceled: sum((u) => u.showings_canceled),
    completed: sum((u) => u.showings_completed),
    lastShowing: units.map((u) => u.last_showing_at).filter((v): v is string => v !== null).sort().at(-1) ?? null,
    applications: sum((u) => u.applications),
    open: sum((u) => u.applications_open),
    screened: sum((u) => u.applications_screened),
    approved: sum((u) => u.applications_approved),
  };
}
