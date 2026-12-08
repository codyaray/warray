import { query } from "@/lib/db";
import { cashByProperty } from "@/lib/metrics/cashflow";
import { leasingFunnel } from "@/lib/metrics/leasing";
import { cashByEntity, type Entity, type Note } from "@/lib/owner";
import { inScope, sq } from "@/lib/scope";

const OPEN = "('New','Assigned','Scheduled','Waiting','Work Done')";
/** How far back "recent" reaches: finished work, bills and notes marked done. */
export const RECENT_DAYS = 30;

export interface Delinquent {
  unit_id: number | null; property_name: string | null; unit_name: string | null; tenant_name: string | null; tenant_status: string | null; tags: string | null;
  amount_receivable: number; d0_30: number; d30_plus: number; deposit: number; last_payment_on: string | null; as_of: string;
}
export interface OpenWork { unit_id: number | null; property_name: string | null; unit_name: string | null; work: string; status: string; priority: string | null; age: number | null }
export interface Bill { bill_date: string; property_name: string | null; payee_name: string | null; account_name: string | null; amount: number; unpaid: number }
export interface Target { value: string; label: string }

export async function ownerData(ids: number[] | null) {
  const [cash, entities, delinquency, funnel, work, openWork, bills, notes, targets, ledger] = await Promise.all([
    cashByProperty(ids),
    sq<Entity>(`
      select p.property_id, coalesce(p.portfolio_name, p.property_name) as entity, p.property_name as building,
             coalesce((select sum(b.unpaid) from silver.bills b where b.org_id = p.org_id and b.property_id = p.property_id), 0) as unpaid_bills
      from silver.properties p where ${inScope("p.property_id")}`, ids),
    sq<Delinquent>(`
      select d.unit_id, p.property_name, d.unit_name, d.tenant_name, d.tenant_status, d.tags, d.amount_receivable, d.d0_30, d.d30_plus, d.deposit,
             d.last_payment_on::text as last_payment_on, d.as_of::text as as_of
      from silver.delinquency d left join silver.properties p on p.org_id = d.org_id and p.property_id = d.property_id
      where d.amount_receivable > 0 and ${inScope("d.property_id")} order by d.d30_plus desc, d.amount_receivable desc`, ids),
    leasingFunnel(ids),
    sq<{ opened: number; completed: number }>(`
      select count(*) filter (where created_on >= current_date - ${RECENT_DAYS})::int as opened,
             count(*) filter (where completed_on >= current_date - ${RECENT_DAYS})::int as completed
      from silver.work_orders where ${inScope("property_id")}`, ids),
    sq<OpenWork>(`
      select w.unit_id, p.property_name, u.unit_name, left(concat_ws(': ', w.issue, w.description), 160) as work, w.status, w.priority, current_date - w.created_on as age
      from silver.work_orders w
      left join silver.properties p on p.org_id = w.org_id and p.property_id = w.property_id
      left join silver.units u on u.org_id = w.org_id and u.unit_id = w.unit_id
      where w.status in ${OPEN} and ${inScope("w.property_id")} order by w.created_on`, ids),
    sq<Bill>(`
      select b.bill_date::text as bill_date, p.property_name, b.payee_name, string_agg(distinct b.account_name, ', ') as account_name,
             sum(coalesce(b.paid, 0) + coalesce(b.unpaid, 0)) as amount, sum(coalesce(b.unpaid, 0)) as unpaid
      from silver.bills b left join silver.properties p on p.org_id = b.org_id and p.property_id = b.property_id
      where b.bill_date >= current_date - ${RECENT_DAYS} and ${inScope("b.property_id")}
      group by b.txn_id, b.bill_date, p.property_name, b.payee_name order by amount desc limit 10`, ids),
    // A group's note shows wherever any of that group's buildings is in view.
    sq<Note>(`
      select n.id, n.section, n.unit_id, n.body, n.created_at::date::text as written_on, n.done_at::date::text as done_on,
             coalesce(case when n.property_id is null then coalesce(g.name, 'Property group ' || n.group_id)
                           else concat_ws(' · ', p.property_name, u.unit_name) end, '') as about
      from app.owner_notes n
      left join silver.properties p on p.org_id = n.org_id and p.property_id = n.property_id
      left join silver.units u on u.org_id = n.org_id and u.unit_id = n.unit_id
      left join app.property_groups g on g.org_id = n.org_id and g.group_id = n.group_id
      where (n.done_at is null or n.done_at >= current_date - ${RECENT_DAYS})
        and case when n.property_id is null
              then exists (select 1 from silver.properties s where s.org_id = n.org_id and s.property_group_id = n.group_id and ${inScope("s.property_id")})
              else ${inScope("n.property_id")} end
      order by n.done_at nulls first, n.created_at desc`, ids),
    sq<Target>(`
      with props as (select org_id, property_id, property_name, property_group_id from silver.properties where ${inScope("property_id")})
      select value, label from (
        select 1 as o, 'g:' || g.group_id as value, g.name as label from app.property_groups g
          where exists (select 1 from props p where p.org_id = g.org_id and p.property_group_id = g.group_id)
        union all
        select 2, 'p:' || property_id, property_name from props
        union all
        select 3, 'u:' || u.unit_id, p.property_name || ' · ' || u.unit_name from props p join silver.units u on u.org_id = p.org_id and u.property_id = p.property_id
      ) t order by o, label`, ids),
    query<{ through: string | null }>("select max(post_date)::text as through from silver.gl_lines where post_date <= current_date"),
  ]);
  return {
    entities: cashByEntity(cash.map((c) => ({ property_id: Number(c.id.slice(2)), operating: c.operating, monthly_need: c.monthly_need })), entities),
    delinquency, funnel, work: work[0], openWork, bills, notes, targets, ledgerThrough: ledger[0]?.through ?? null,
  };
}
