import { inScope, sq } from "@/lib/scope";

const LAST_24 = "month >= date_trunc('month', current_date) - interval '23 months'";

export interface Monthly { month: string; [k: string]: string | number | null }

export async function accountantData(ids: number[] | null) {
  const [integrity, cash, deposits, receipts, billsMonthly, apAging, unpaidBills, equity, arAging] = await Promise.all([
    sq<{ lines: number; txns: number; debit: number; credit: number; unbalanced_txns: number }>(`
      select count(*)::int lines, count(distinct txn_id)::int txns, sum(debit) debit, sum(credit) credit,
        (select count(*)::int from (select txn_id from silver.gl_lines where ${inScope('property_id')} group by txn_id having round(sum(debit)-sum(credit),2) <> 0) x) unbalanced_txns
      from silver.gl_lines where ${inScope('property_id')}`, ids),
    sq<Monthly>(`
      select to_char(month,'YYYY-MM') as month,
        sum(balance) filter (where role='operating_cash') operating, sum(balance) filter (where role='reserve_cash') reserves
      from gold.cash_balance_monthly where ${LAST_24} and ${inScope('property_id')} group by month order by month`, ids),
    sq<Monthly>(`
      select to_char(month,'YYYY-MM') as month,
        sum(balance) filter (where role='deposit_liability') held_liability, sum(balance) filter (where role='deposit_cash') deposit_cash
      from gold.cash_balance_monthly where ${LAST_24} and ${inScope('property_id')} group by month order by month`, ids),
    sq<Monthly>(`
      select to_char(month,'YYYY-MM') as month,
        sum(credit-debit) filter (where txn_type in ('CC receipt')) card,
        sum(credit-debit) filter (where txn_type in ('eCheck receipt','ECP receipt')) ach,
        sum(credit-debit) filter (where txn_type = 'Receipt') check_cash,
        sum(credit-debit) filter (where txn_type not in ('CC receipt','eCheck receipt','ECP receipt','Receipt')) other
      from silver.gl_lines g join silver.accounts a using (account_id)
      where a.account_class = 'rent_income' and ${LAST_24} and ${inScope('g.property_id')} group by month order by month`, ids),
    sq<Monthly>(`
      select to_char(date_trunc('month', bill_date),'YYYY-MM') as month, sum(coalesce(paid,0)+coalesce(unpaid,0)) billed, sum(coalesce(unpaid,0)) still_unpaid
      from silver.bills where date_trunc('month', bill_date) >= date_trunc('month', current_date) - interval '23 months' and ${inScope('property_id')}
      group by 1 order by 1`, ids),
    sq<{ bucket: string; amount: number; bills: number }>(`
      select case when due_date >= current_date then 'Not yet due'
                  when current_date - due_date <= 30 then '1–30 days late'
                  when current_date - due_date <= 60 then '31–60 days late' else '60+ days late' end bucket,
             sum(unpaid) amount, count(*)::int bills
      from silver.bills where unpaid > 0 and ${inScope('property_id')} group by 1
      order by min(case when due_date >= current_date then 0 else current_date - due_date end)`, ids),
    sq<{ payee_name: string; due_date: string; unpaid: number; approval_status: string; account_name: string }>(`
      select payee_name, due_date, unpaid, approval_status, account_name from silver.bills where unpaid > 0 and ${inScope('property_id')} order by due_date limit 25`, ids),
    sq<Monthly>(`
      select to_char(month,'YYYY-MM') as month,
        sum(amount) filter (where account_class='owner_distribution') distributions,
        sum(amount) filter (where account_class='owner_contribution') contributions
      from gold.pnl_monthly where ${LAST_24} and ${inScope('property_id')} group by month order by month`, ids),
    sq<{ bucket: string; amount: number }>(`
      select b.bucket, b.amount from (
        select '0–30' bucket, 1 o, sum(d0_30) amount from silver.receivables where ${inScope('property_id')} union all
        select '30–60', 2, sum(d30_60) from silver.receivables where ${inScope('property_id')} union all
        select '60–90', 3, sum(d60_90) from silver.receivables where ${inScope('property_id')} union all
        select '90+', 4, sum(d90_plus) from silver.receivables where ${inScope('property_id')}) b order by b.o`, ids),
  ]);
  return { integrity: integrity[0], cash, deposits, receipts, billsMonthly, apAging, unpaidBills, equity, arAging };
}
