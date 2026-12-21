// What one import of one property group asks AppFolio for, and how a call's rows are stored. Used by
// scripts/appfolio-import.ts and scripts/nightly.ts. Nothing here calls AppFolio.

import { IMPORT_LOCK_KEY } from "../src/lib/import-lock.ts";

export type Row = Record<string, unknown>;
export interface Job { report: string; scope: string; body: Record<string, unknown>; }

/** Anything with pg's query method. */
export interface Db {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

/** How far back history goes unless --since says otherwise. */
export const DEFAULT_SINCE = "2021-01";

/** The calendar months from `from` (YYYY-MM) through the month of `today`; only the newest `last` of them if given. */
export function months(from: string, today: string, last?: number): { ym: string; first: string; last: string }[] {
  const out: { ym: string; first: string; last: string }[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ny, nm] = today.slice(0, 7).split("-").map(Number);
  while (y < ny || (y === ny && m <= nm)) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    out.push({ ym, first: `${ym}-01`, last: end });
    if (++m > 12) { m = 1; y++; }
  }
  return last === undefined ? out : out.slice(-last);
}

/** One call per month. */
function monthlyJobs(scoped: Row, { ym, first, last }: { ym: string; first: string; last: string }): Job[] {
  return [
    { report: "general_ledger", scope: ym, body: { ...scoped, posted_on_from: first, posted_on_to: last } },
    { report: "bill_detail", scope: ym, body: { ...scoped, occurred_on_from: first, occurred_on_to: last } },
    { report: "trial_balance", scope: ym, body: { ...scoped, posted_on_from: first, posted_on_to: last } },
    { report: "income_statement", scope: ym, body: { ...scoped, posted_on_from: first, posted_on_to: last } },
    { report: "annual_budget_comparative", scope: ym, body: { ...scoped, occurred_on_to: ym } },
    // Tenant ledger inputs: opening balance, charges, payments and ending balance per occupancy and
    // account (resident_financial_activity), and each individual payment (receivables_activity).
    { report: "resident_financial_activity", scope: ym, body: { ...scoped, occurred_on_from: first, occurred_on_to: last, tenant_statuses: ["0", "1", "2", "3", "4"] } },
    { report: "receivables_activity", scope: ym, body: { ...scoped, receipt_date_from: first, receipt_date_to: last } },
  ];
}

export const MONTHLY_REPORTS: string[] = monthlyJobs({}, { ym: "", first: "", last: "" }).map((j) => j.report);

export interface PlanOptions {
  group: string;
  today: string;
  since: string;
  /** Limits the monthly reports to this many months, this one included. Every other report keeps its window. */
  lastMonths?: number;
  only?: string[];
}

export function buildJobs({ group, today, since, lastMonths, only }: PlanOptions): Job[] {
  const scoped = { property_visibility: "all", properties: { property_groups_ids: [Number(group)] } };
  const jobs: Job[] = [];
  // Directories and snapshots: the group filter is applied; scope is empty (content hash gives versions).
  // property_directory comes first: it says which properties the group has.
  for (const report of ["property_directory", "unit_directory", "rent_roll", "unit_turn_detail", "lease_expiration_detail",
    "loans", "owner_directory", "rentable_items"]) jobs.push({ report, scope: "", body: { ...scoped } });
  jobs.push({ report: "tenant_directory", scope: "", body: { ...scoped, tenant_statuses: "all" } });
  // Without a received range these two return only about the last month.
  jobs.push({ report: "guest_cards", scope: "", body: { ...scoped, received_on_from: `${since}-01`, received_on_to: today } });
  jobs.push({ report: "rental_applications", scope: "", body: { ...scoped, received_on_from: `${since}-01`, received_on_to: today } });
  // Without showing_date_from/to the report returns nothing. Upcoming showings are included, hence the end date ahead.
  const ahead = new Date(Date.parse(today) + 90 * 86_400_000).toISOString().slice(0, 10);
  jobs.push({ report: "showings", scope: "", body: { ...scoped, showing_date_from: `${since}-01`, showing_date_to: ahead } });
  jobs.push({ report: "work_order", scope: "", body: { ...scoped, work_order_statuses: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"], status_date_range_from: `${since}-01`, status_date_range_to: today } });
  // As-of reports: one scope per day imported, so a later run adds a new dated version.
  jobs.push({ report: "aged_receivables_detail", scope: today, body: { ...scoped, occurred_on_to: today } });
  jobs.push({ report: "delinquency", scope: today, body: { ...scoped } });
  // Account-wide structure (not filterable): the chart of accounts, needed to read the GL. No people data.
  jobs.push({ report: "chart_of_accounts", scope: "", body: { property_visibility: "all" } });
  for (const month of months(since, today, lastMonths)) jobs.push(...monthlyJobs(scoped, month));
  return only ? jobs.filter((j) => only.includes(j.report)) : jobs;
}

// ---- one at a time ---------------------------------------------------------------------------

export const LOCKED_MESSAGE = "Another AppFolio import is running (AppFolio refuses two at once). Try again when it has finished.";
export const LOCKED_EXIT = 75; // EX_TEMPFAIL

/**
 * One import at a time per database. A session advisory lock: PostgreSQL releases it when the connection closes, however
 * the importer ends.
 */
export async function takeImportLock(db: Db): Promise<boolean> {
  const { rows } = await db.query("select pg_try_advisory_lock(hashtext($1)) as locked", [IMPORT_LOCK_KEY]);
  return rows[0].locked === true;
}

// ---- storage ---------------------------------------------------------------------------------

/** The property ids a property_directory call returned: what the group holds. */
export const propertyIds = (rows: Row[]): number[] =>
  [...new Set(rows.map((r) => Number(r.property_id)).filter((id) => Number.isSafeInteger(id) && id > 0))];

/** What the group held the last time it was asked, for a run that does not ask again (--only, --resume). */
export async function knownPropertyIds(db: Db, orgId: string, group: string): Promise<number[] | null> {
  const { rows } = await db.query(
    `select property_ids from bronze.sync_runs
     where org_id = $1 and report = 'property_directory' and status = 'ok' and property_ids is not null
       and params #>> '{properties,property_groups_ids,0}' = $2
     order by id desc limit 1`,
    [orgId, group],
  );
  return rows[0]?.property_ids?.map(Number) ?? null;
}

/**
 * Store one finished call and mark its run ok, in one transaction: a call that fails part way must not take rows away
 * from the last run that worked (a row belongs to the run that saw it last).
 */
export async function storeRun(
  db: Db,
  run: { id: string; report: string; scope: string; pages: number; fetched: number; propertyIds: number[] | null },
  batch: { h: string; p: Row }[],
): Promise<void> {
  await db.query("begin");
  try {
    for (let i = 0; i < batch.length; i += 500) {
      await db.query(
        `insert into bronze.appfolio_report_rows (report, scope, row_hash, payload, first_seen_run_id, last_seen_run_id)
         select $1, $2, e->>'h', e->'p', $3, $3 from jsonb_array_elements($4::jsonb) e
         on conflict (org_id, report, scope, row_hash) do update set last_seen_run_id = excluded.last_seen_run_id, last_seen_at = now()`,
        [run.report, run.scope, run.id, JSON.stringify(batch.slice(i, i + 500))],
      );
    }
    await db.query(
      "update bronze.sync_runs set status='ok', finished_at=clock_timestamp(), pages=$2, rows_fetched=$3, property_ids=$4 where id=$1",
      [run.id, run.pages, run.fetched, run.propertyIds],
    );
    await db.query("commit");
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
