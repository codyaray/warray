import { sq, inScope } from "@/lib/scope";
import { monthLabel } from "@/lib/format";
import type { WatchItem } from "@/components/ui";
import { GROUP_LABELS } from "./pnl";

const usd = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;

/**
 * Things worth a look, found by simple rules over the data (no model):
 *  - an expense group at a property in a recent month well above that property's usual month,
 *  - a property collecting under 92% of its scheduled rent in a recent month,
 *  - a property losing two or more occupied units in a month,
 *  - a property whose trailing-12-month expense ratio is 15 points above the rest.
 * Each links to the page that shows why.
 */
export async function watchList(ids: number[] | null): Promise<WatchItem[]> {
  const [spikes, dips, drops, ratios] = await Promise.all([
    sq<{ property_id: number; property_name: string; grp: string; month: string; amt: number; med: number }>(`
      with m as (
        select property_id, expense_group grp, month, sum(amount) amt from gold.pnl_monthly
        where account_class = 'operating_expense' and ${inScope("property_id")}
          and month >= date_trunc('month', current_date) - interval '15 months' and month < date_trunc('month', current_date)
        group by 1, 2, 3),
      base as (select property_id, grp, percentile_cont(0.5) within group (order by amt) med from m
               where month < date_trunc('month', current_date) - interval '3 months' group by 1, 2)
      select m.property_id, pr.property_name, m.grp, to_char(m.month,'YYYY-MM') as month, m.amt, b.med
      from m join base b using (property_id, grp) join silver.properties pr using (property_id)
      where m.month >= date_trunc('month', current_date) - interval '3 months' and m.amt > greatest((select value from app.settings where key = 'anomaly_min_amount'), (select value from app.settings where key = 'anomaly_ratio') * b.med)
      order by m.amt - b.med desc limit 4`, ids),
    sq<{ property_id: number; property_name: string; month: string; pct: number }>(`
      select r.property_id, pr.property_name, to_char(r.month,'YYYY-MM') as month, round(100 * r.collected_in_month / nullif(r.scheduled, 0), 1) pct
      from gold.rent_collection_monthly r join silver.properties pr using (property_id)
      where ${inScope("r.property_id")} and r.month >= date_trunc('month', current_date) - interval '3 months' and r.month < date_trunc('month', current_date)
        and r.scheduled > 0 and r.collected_in_month / r.scheduled < 0.92
      order by 4 limit 3`, ids),
    sq<{ property_id: number; property_name: string; month: string; lost: number }>(`
      select property_id, property_name, to_char(month,'YYYY-MM') as month, lost from (
        select property_id, property_name, month, lag(occupied_units) over (partition by property_id order by month) - occupied_units lost
        from gold.occupancy_monthly where ${inScope("property_id")}) x
      where lost >= 2 and month >= date_trunc('month', current_date) - interval '4 months' and month < date_trunc('month', current_date)
      order by lost desc limit 3`, ids),
    sq<{ property_id: number; property_name: string; ratio: number; rest: number }>(`
      with t as (select property_id,
          sum(amount) filter (where account_class = 'operating_expense') opex, sum(amount) filter (where account_class in ('rent_income','other_income')) rev
        from gold.pnl_monthly where month >= date_trunc('month', current_date) - interval '12 months' and month < date_trunc('month', current_date) group by 1)
      select t.property_id, pr.property_name, round(100 * t.opex / nullif(t.rev, 0), 1) ratio,
        round(100 * (sum(t.opex) over () - t.opex) / nullif(sum(t.rev) over () - t.rev, 0), 1) rest
      from t join silver.properties pr using (property_id) where ${inScope("t.property_id")}`, ids),
  ]);
  const items: WatchItem[] = [];
  for (const r of spikes) {
    items.push({ severity: "serious", text: `${r.property_name}: ${GROUP_LABELS[r.grp] ?? r.grp} was ${usd(r.amt)} in ${monthLabel(r.month)}, against a usual ${usd(r.med)} a month`, href: `/pnl?e=p:${r.property_id}&g=${r.grp}&period=m:${r.month}` });
  }
  for (const r of ratios) {
    if (r.rest !== null && r.ratio !== null && r.ratio - r.rest >= 15) {
      items.push({ severity: "serious", text: `${r.property_name}: expenses are ${r.ratio}% of revenue over 12 months, against ${r.rest}% at the other properties`, href: `/pnl?e=p:${r.property_id}` });
    }
  }
  for (const r of dips) {
    items.push({ severity: "warning", text: `${r.property_name}: only ${r.pct}% of scheduled rent was collected in ${monthLabel(r.month)}`, href: `/dashboard/property-manager/rent` });
  }
  for (const r of drops) {
    items.push({ severity: "warning", text: `${r.property_name}: occupied units fell by ${r.lost} in ${monthLabel(r.month)}`, href: `/dashboard/property-manager/leases` });
  }
  return items;
}
