import { cache } from "react";
import type { AccountRole, ChartAccount } from "@/lib/accounts";
import { query } from "@/lib/db";

export const CHART_SQL = `
  select a.number, a.name, a.appfolio_type, m.role, m.expense_group
  from silver.accounts a left join app.account_mapping m on m.org_id = a.org_id and m.account_number = a.number
  order by a.number`;

/** Every account in the organization's chart, with what it is mapped to. */
export async function chartOfAccounts(): Promise<ChartAccount[]> {
  return query<ChartAccount>(CHART_SQL);
}

export type RoleAccounts = Partial<Record<AccountRole, string[]>>;

/**
 * Which accounts hold each role, as "number name", and how many expense accounts have no group. A mapped number that is
 * not in the chart does not count: nothing is posted to it.
 */
export const accountMap = cache(async (): Promise<{ roles: RoleAccounts; ungrouped: number }> => {
  const [mapped, loose] = await Promise.all([
    query<{ role: AccountRole; account: string }>(`
      select m.role, a.number || ' ' || a.name as account
      from app.account_mapping m join silver.accounts a on a.org_id = m.org_id and a.number = m.account_number
      where m.role is not null order by a.number`),
    query<{ n: number }>(`
      select count(*)::int as n
      from silver.accounts a left join app.account_mapping m on m.org_id = a.org_id and m.account_number = a.number
      where a.account_class = 'operating_expense' and m.expense_group is null`),
  ]);
  const roles: RoleAccounts = {};
  for (const r of mapped) (roles[r.role] ??= []).push(r.account);
  return { roles, ungrouped: loose[0]?.n ?? 0 };
});

/** The mapped account(s) for a sentence on a page, or generic words when none is mapped. */
export async function accountText(role: AccountRole, fallback: string): Promise<string> {
  const accounts = (await accountMap()).roles[role] ?? [];
  if (accounts.length === 0) return fallback;
  return accounts.length > 3 ? `${accounts.length} mapped accounts` : accounts.join(", ");
}
