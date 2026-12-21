import { query } from "@/lib/db";
import { monthLabel, pct } from "@/lib/format";
import { inScope } from "@/lib/scope";
import type { Period } from "@/lib/period";

// Utility recovery: the share of the water and sewer bill billed back to tenants. Which accounts count as the bill and
// which as back-billing is the organization's setting (app.utility_recovery_rules); defined in docs/METRICS.md.

export type UtilityRow = { key: string; label: string; cost: number; recovered: number; pct: number | null };

type Raw = { key: string; label: string; cost: number; recovered: number };

const P = (ids: number[] | null, p: Period) => [ids, p.from, p.to];
const PERIOD = "u.month >= $2::date and u.month < $3::date";

/** Recovered as a percentage of cost. Nothing to recover when there was no cost, so no percentage rather than a made-up one. */
export function recoveryPct(recovered: number, cost: number): number | null {
  return cost > 0 ? pct(recovered, cost) : null;
}

const withPct = (r: Raw): UtilityRow => ({ ...r, pct: recoveryPct(r.recovered, r.cost) });

/** The rows with a percentage each, and a closing total row (id `total`) that sums them, so a range reads as one figure. */
export function withTotal(rows: Raw[]): UtilityRow[] {
  const total = rows.reduce((t, r) => ({ ...t, cost: t.cost + r.cost, recovered: t.recovered + r.recovered }), { key: "total", label: "Total", cost: 0, recovered: 0 });
  return [...rows.map(withPct), withPct(total)];
}

/** Cost and recovery for each month in the scope and period, oldest first. */
export async function utilityByMonth(ids: number[] | null, p: Period) {
  const rows = await query<Omit<Raw, "label">>(`
    select to_char(u.month, 'YYYY-MM') as key, sum(u.cost)::float as cost, sum(u.recovered)::float as recovered
    from gold.utility_recovery_monthly u where ${inScope("u.property_id")} and ${PERIOD} group by 1 order by 1`, P(ids, p));
  return withTotal(rows.map((r) => ({ ...r, label: monthLabel(r.key) })));
}

/** Cost and recovery for each building in the scope and period, largest cost first. */
export async function utilityByProperty(ids: number[] | null, p: Period) {
  const rows = await query<Raw>(`
    select u.property_id::text as key, coalesce(pr.property_name, 'Property ' || u.property_id) as label, sum(u.cost)::float as cost, sum(u.recovered)::float as recovered
    from gold.utility_recovery_monthly u left join silver.properties pr on pr.org_id = u.org_id and pr.property_id = u.property_id
    where ${inScope("u.property_id")} and ${PERIOD} group by 1, 2 order by 3 desc, 2`, P(ids, p));
  return withTotal(rows);
}
