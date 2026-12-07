"use server";

import { revalidatePath } from "next/cache";
import type pg from "pg";
import { isAccountRole, isExpenseGroup, suggestionsFor, type ChartAccount } from "@/lib/accounts";
import { write } from "@/lib/db-write";
import { CHART_SQL } from "@/lib/metrics/accounts";

type Row = { number: string; role: string | null; expense_group: string | null };

const ROWS = "jsonb_to_recordset($1::jsonb) as s(number text, role text, expense_group text)";

/**
 * Store these accounts' mapping (nothing chosen removes it) and, if anything changed, rebuild this organization's
 * derived tables in the same transaction, so no page sees one without the other.
 */
async function store(db: pg.PoolClient, rows: Row[]) {
  const params = [JSON.stringify(rows)];
  const removed = await db.query(
    `delete from app.account_mapping m using ${ROWS} where m.account_number = s.number and s.role is null and s.expense_group is null`, params);
  const saved = await db.query(
    `insert into app.account_mapping as m (account_number, role, expense_group)
     select s.number, s.role, s.expense_group from ${ROWS}
     where (s.role is not null or s.expense_group is not null) and exists (select 1 from silver.accounts a where a.number = s.number)
     on conflict (org_id, account_number) do update set role = excluded.role, expense_group = excluded.expense_group
     where (m.role, m.expense_group) is distinct from (excluded.role, excluded.expense_group)`, params);
  if ((removed.rowCount ?? 0) + (saved.rowCount ?? 0) > 0) await db.query("select silver.refresh_accounts()");
}

/** The accounts shown in the table, as the admin left them. */
export async function saveMapping(formData: FormData) {
  const rows = [...new Set(formData.getAll("number").map(String))].map((number) => {
    const role = formData.get(`role:${number}`);
    const group = formData.get(`group:${number}`);
    return { number, role: isAccountRole(role) ? role : null, expense_group: isExpenseGroup(group) ? group : null };
  });
  await write("org.manage", (db) => store(db, rows));
  revalidatePath("/", "layout");
}

/** The suggestions the admin left ticked. Worked out again here: the form only says which accounts. */
export async function acceptSuggestions(formData: FormData) {
  const accepted = new Set(formData.getAll("accept").map(String));
  await write("org.manage", async (db) => {
    const chart = (await db.query<ChartAccount>(CHART_SQL)).rows;
    await store(db, suggestionsFor(chart).filter((a) => accepted.has(a.number))
      .map((a) => ({ number: a.number, role: a.suggestion.role, expense_group: a.suggestion.group })));
  });
  revalidatePath("/", "layout");
}
