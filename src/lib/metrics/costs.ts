import { query } from "@/lib/db";

const PARAMS = (ids: number[] | null, p: { from: string; to: string }) => [ids, p.from, p.to];
const WHERE = `($1::bigint[] is null or c.property_id = any($1::bigint[])) and c.post_date >= $2::date and c.post_date < $3::date`;

export type CostSummary = { cost_type: string; total: number; operating_cash: number; escrow: number; mgmt_card: number; journal: number; lines: number };

/** Cost lines in the scope and period, by cost type and by how they were paid. */
export async function costSummary(ids: number[] | null, p: { from: string; to: string }) {
  return query<CostSummary>(`
    select c.cost_type, sum(c.amount)::float total,
           coalesce(sum(c.amount) filter (where c.paid_via = 'Operating cash'), 0)::float operating_cash,
           coalesce(sum(c.amount) filter (where c.paid_via = 'Escrow'), 0)::float escrow,
           coalesce(sum(c.amount) filter (where c.paid_via = 'Management company card'), 0)::float mgmt_card,
           coalesce(sum(c.amount) filter (where c.paid_via = 'Journal entry'), 0)::float journal,
           count(*)::int lines
    from gold.cost_lines c where ${WHERE} group by 1 order by sum(c.amount) desc`, PARAMS(ids, p));
}

/** One cost type: by building, account, vendor and job, plus the largest lines. */
export async function costDetail(type: string, ids: number[] | null, p: { from: string; to: string }, filter: { opexOnly: boolean; jobType: string | null }) {
  const params = [...PARAMS(ids, p), type, filter.opexOnly, filter.jobType];
  const W = `${WHERE} and c.cost_type = $4 and (not $5::boolean or c.account_class = 'operating_expense') and ($6::text is null or coalesce(c.job_type, 'none') = $6)`;
  const [byBuilding, byAccount, byVendor, lines, byMonth, byJob] = await Promise.all([
    query<{ property_id: number; name: string; total: number; lines: number }>(`
      select c.property_id, coalesce(pr.property_name, 'Property ' || c.property_id) name, sum(c.amount)::float total, count(*)::int lines
      from gold.cost_lines_tagged c left join silver.properties pr using (property_id) where ${W} group by 1, 2 order by 3 desc`, params),
    query<{ account: string; total: number; lines: number }>(`
      select c.account_number || ' ' || c.account_name account, sum(c.amount)::float total, count(*)::int lines
      from gold.cost_lines_tagged c where ${W} group by 1 order by 2 desc`, params),
    query<{ vendor: string; total: number; lines: number }>(`
      select coalesce(nullif(c.vendor, ''), '(journal entry, no vendor)') vendor, sum(c.amount)::float total, count(*)::int lines
      from gold.cost_lines_tagged c where ${W} group by 1 order by 2 desc limit 25`, params),
    query<{ post_date: string; property_name: string | null; vendor: string | null; description: string | null; account: string; paid_via: string; job_title: string | null; amount: number }>(`
      select to_char(c.post_date, 'YYYY-MM-DD') post_date, pr.property_name, c.vendor, left(c.description, 120) description,
             c.account_number || ' ' || c.account_name account, c.paid_via, c.job_title, c.amount::float amount
      from gold.cost_lines_tagged c left join silver.properties pr using (property_id) where ${W} order by abs(c.amount) desc limit 60`, params),
    query<Record<string, string | number | null>>(`
      select c.month, sum(c.amount) filter (where c.paid_via = 'Operating cash')::float operating_cash, sum(c.amount) filter (where c.paid_via = 'Escrow')::float escrow,
             sum(c.amount) filter (where c.paid_via = 'Management company card')::float mgmt_card, sum(c.amount) filter (where c.paid_via = 'Journal entry')::float journal
      from gold.cost_lines_tagged c where ${W} group by 1 order by 1`, params),
    query<{ job_key: string | null; job_title: string | null; job_type: string; total: number; lines: number }>(`
      select c.job_key, c.job_title, coalesce(c.job_type, 'none') job_type, sum(c.amount)::float total, count(*)::int lines
      from gold.cost_lines_tagged c where ${W} group by 1, 2, 3 order by 4 desc`, params),
  ]);
  return { byBuilding, byAccount, byVendor, lines, byMonth, byJob };
}

export type CostRule = { id: number; priority: number; match_field: string; pattern: string; cost_type: string; note: string | null };

export async function costRules() {
  return query<CostRule>("select id, priority, match_field, pattern, cost_type, note from app.cost_type_rules order by priority, id");
}

/** The largest cost lines no rule claims, so the rules can be improved. */
export async function unclassified(ids: number[] | null, p: { from: string; to: string }) {
  return query<{ post_date: string; property_name: string | null; vendor: string | null; description: string | null; account: string; amount: number }>(`
    select to_char(c.post_date, 'YYYY-MM-DD') post_date, pr.property_name, c.vendor, left(c.description, 120) description, c.account_number || ' ' || c.account_name account, c.amount::float amount
    from gold.cost_lines c left join silver.properties pr using (property_id) where ${WHERE} and c.cost_type = 'Unclassified'
    order by abs(c.amount) desc limit 40`, PARAMS(ids, p));
}
