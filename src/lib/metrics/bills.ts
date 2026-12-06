import { query } from "@/lib/db";

export type BillRow = { property_name: string | null; payee_name: string; account_name: string; approval_status: string; bill_date: string; due_date: string; payment_date: string | null; paid: number; unpaid: number; days_overdue: number | null };

/** The bill lines entered in one month (by bill date), unpaid first, with how much of each is still unpaid. */
export async function billsForMonth(month: string, ids: number[] | null) {
  return query<BillRow>(`
    select p.property_name, b.payee_name, b.account_name, b.approval_status,
           to_char(b.bill_date, 'YYYY-MM-DD') bill_date, to_char(b.due_date, 'YYYY-MM-DD') due_date, to_char(b.payment_date, 'YYYY-MM-DD') payment_date,
           coalesce(b.paid, 0)::float paid, coalesce(b.unpaid, 0)::float unpaid,
           case when b.unpaid > 0 then (current_date - b.due_date::date) end as days_overdue
    from silver.bills b left join silver.properties p on p.property_id = b.property_id
    where to_char(b.bill_date, 'YYYY-MM') = $2 and ($1::bigint[] is null or b.property_id = any($1::bigint[]))
    order by b.unpaid desc, b.bill_date desc, b.paid desc`, [ids, month]);
}
