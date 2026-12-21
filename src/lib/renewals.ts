// Lease renewals: wording and sums. The rows come from `gold.lease_renewals`, `gold.relet_uplift` and
// `silver.lease_expirations` (docs/METRICS.md, "Renewals").

/** One lease still to end, from AppFolio's lease expiration report. */
export interface ExpiringLease {
  property_name: string | null;
  unit_name: string | null;
  /** YYYY-MM-DD; null for a month-to-month lease. */
  lease_expires: string | null;
  rent: number | null;
  market_rent: number | null;
  renewal_status: string | null;
}

/** One renewal: the same occupancy continuing on a new lease. */
export interface Renewal {
  property_name: string | null;
  unit_name: string | null;
  renewed_on: string;
  starts_later: boolean;
  rent_before: number | null;
  rent_after: number | null;
  uplift: number | null;
  uplift_pct: number | null;
  annual_value_added: number | null;
}

/** A tenancy that started after another in the same unit, against that tenant's last rent. Not a renewal. */
export interface Relet {
  property_name: string | null;
  unit_name: string | null;
  move_in: string;
  previous_rent: number;
  new_rent: number;
  uplift: number;
  uplift_pct: number;
  annual_value_added: number;
}

export const MONTH_TO_MONTH = "Month-to-month";

/** Leases ending per month, soonest first, with month-to-month leases last. Month is YYYY-MM. */
export function expiringByMonth(leases: ExpiringLease[]) {
  const by = new Map<string, { month: string; leases: number; eligible: number; rent: number; market_rent: number }>();
  for (const l of leases) {
    const month = l.lease_expires ? l.lease_expires.slice(0, 7) : MONTH_TO_MONTH;
    const row = by.get(month) ?? { month, leases: 0, eligible: 0, rent: 0, market_rent: 0 };
    row.leases += 1;
    if (l.renewal_status === "Eligible") row.eligible += 1;
    row.rent += l.rent ?? 0;
    row.market_rent += l.market_rent ?? 0;
    by.set(month, row);
  }
  return [...by.values()].sort((a, b) => (a.month === MONTH_TO_MONTH ? 1 : b.month === MONTH_TO_MONTH ? -1 : a.month.localeCompare(b.month)));
}

/** Leases ending from `today` up to `days` days ahead (UTC calendar days). Month-to-month leases have no end and are left out. */
export function expiringWithin(leases: ExpiringLease[], days: number, today: Date): ExpiringLease[] {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const from = day(today);
  const to = day(new Date(today.getTime() + days * 86_400_000));
  return leases.filter((l) => l.lease_expires !== null && l.lease_expires >= from && l.lease_expires <= to);
}

/** What the renewals add up to. Only renewals with a known old rent count towards the value and the average. */
export function renewalTotals(renewals: Renewal[]) {
  const measured = renewals.filter((r) => r.annual_value_added !== null && r.rent_before !== null);
  const before = measured.reduce((s, r) => s + (r.rent_before as number), 0);
  const uplift = measured.reduce((s, r) => s + (r.uplift as number), 0);
  return {
    renewed: renewals.filter((r) => !r.starts_later).length,
    signedLater: renewals.filter((r) => r.starts_later).length,
    measured: measured.length,
    annualValueAdded: measured.reduce((s, r) => s + (r.annual_value_added as number), 0),
    /** Total uplift over total old rent, so a large lease weighs more than a small one. Null with nothing measured. */
    avgUpliftPct: before > 0 ? Math.round((1000 * uplift) / before) / 10 : null,
  };
}

/** The "State" cell of a renewal row. */
export function renewalState(r: Pick<Renewal, "starts_later" | "rent_before">): string {
  if (r.starts_later) return "Signed, starts later";
  return r.rent_before === null ? "Renewed, old rent unknown" : "Renewed";
}

/** Rent against what the unit would ask today, as a percentage under (negative) or over market. Null without both. */
export function vsMarketPct(rent: number | null, market: number | null): number | null {
  return rent && market ? Math.round((1000 * (rent - market)) / market) / 10 : null;
}
