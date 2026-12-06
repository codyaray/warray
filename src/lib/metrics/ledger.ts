import { query } from "@/lib/db";
import { inScope, sq } from "@/lib/scope";
import type { Monthly } from "./accountant";

export async function ledgerData(unit: string | null, ids: number[] | null) {
  const [units, rollup, recon, rows, ar] = await Promise.all([
    sq<{ key: string; label: string }>(`
      select distinct property_name || '|' || unit_name as key, property_name || ' · ' || unit_name as label
      from gold.rent_ledger where ${inScope("property_id")} order by 2`, ids),
    sq<Monthly>(`
      select to_char(month,'YYYY-MM') as month, sum(scheduled) scheduled, sum(collected_in_month) collected_in_month, sum(paid_to_current) paid_to_current,
        sum(arrears_collected) arrears_collected, sum(prepaid_added) prepaid_added, sum(collected_by_month_end) collected_by_month_end,
        sum(collected_to_date) collected_to_date, sum(arrears_current) arrears_current, sum(balance_former_tenants) balance_former_tenants
      from gold.rent_collection_monthly
      where month >= date_trunc('month', current_date) - interval '23 months' and month < date_trunc('month', current_date) and ${inScope("property_id")}
      group by month order by month`, ids),
    // Do the ledger's payments tie to the general ledger's rent receipts?
    sq<Monthly>(`
      select to_char(r.month,'YYYY-MM') as month, r.ledger_paid, coalesce(g.gl_rent,0) gl_rent, round(r.ledger_paid - coalesce(g.gl_rent,0), 2) difference
      from (select month, sum(collected_in_month) ledger_paid from gold.rent_collection_monthly where ${inScope("property_id")} group by month) r
      left join (select month, sum(amount) gl_rent from gold.pnl_monthly where account_class='rent_income' and ${inScope("property_id")} group by 1) g using (month)
      where r.month >= date_trunc('month', current_date) - interval '11 months' order by r.month`, ids),
    unit
      ? query<Monthly>(`
          select to_char(month,'YYYY-MM') as month, dense_rank() over (order by min(first_seen)) ledger,
            round(sum(opening)) opening, round(sum(charges)) charges, round(sum(paid)) paid, round(sum(paid_to_prior_balance)) to_prior,
            round(sum(paid_to_current_charge)) to_current, round(sum(prepaid_added)) prepaid, round(sum(ending)) ending, bool_or(is_active) active
          from (select l.*, min(month) over (partition by ledger_key) first_seen from gold.rent_ledger l
                where property_name || '|' || unit_name = $1) x
          group by month, ledger_key order by 1 desc, 2`, [unit])
      : Promise.resolve([] as Monthly[]),
    sq<{ ar_total: number; ledger_current: number }>(`
      select (select coalesce(sum(amount_receivable),0) from silver.receivables where ${inScope("property_id")}) ar_total,
             (select coalesce(sum(arrears_current),0) from gold.rent_collection_monthly where month = (select max(month) from gold.rent_collection_monthly) and ${inScope("property_id")}) ledger_current`, ids),
  ]);
  return { units, rollup, recon, rows, ar: ar[0] };
}
