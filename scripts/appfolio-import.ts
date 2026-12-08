// Import AppFolio Reports API rows for ONE property group of ONE organization into Bronze (bronze.appfolio_report_rows).
// Read-only against AppFolio. Idempotent: rows are keyed by (report, scope, content hash), so a
// second run only moves last_seen_*. Prints counts only, never row values.
//
//   node --env-file=.env.local scripts/appfolio-import.ts --group <id> \
//        [--org <slug>] [--since 2021-01] [--only general_ledger,rent_roll] [--resume]
//
// Credentials are the organization's saved ones (/settings/appfolio). With one organization and none saved, those in the
// environment are used: add --env-file=.env.prod BEFORE .env.local, so the local DATABASE_URL wins.

import { createHash } from "node:crypto";
import pg from "pg";
import { appfolioOrigin, loadCredentials, nextPageUrl } from "../src/lib/appfolio-credentials.ts";

const DATABASE_URL = process.env.DATABASE_URL ?? "";
const MIN_GAP_MS = 2300; // the reported limit is 7 calls per 15 s; next_page_url calls are not limited

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}
function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

const GROUP = arg("group") ?? process.env.APPFOLIO_PROPERTY_GROUP_ID ?? "";
if (!/^\d+$/.test(GROUP)) fail("Pass --group <property group id> (or set APPFOLIO_PROPERTY_GROUP_ID).");
if (!DATABASE_URL) fail("DATABASE_URL is missing.");
const local = /@(127\.0\.0\.1|localhost)[:/]/.test(DATABASE_URL);
if (!local && !process.argv.includes("--allow-remote")) fail("DATABASE_URL is not local. Pass --allow-remote to import into a hosted database.");

let lastCall = 0;
async function throttle(): Promise<void> {
  const wait = lastCall + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
}

type Row = Record<string, unknown>;

async function post(url: string, body: unknown, limited: boolean): Promise<{ rows: Row[]; next: string | null }> {
  for (let attempt = 1; ; attempt++) {
    if (limited) await throttle();
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: AUTH, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const json: unknown = await res.json();
      if (Array.isArray(json)) return { rows: json as Row[], next: null };
      const o = json as { results?: Row[]; next_page_url?: string | null };
      if (!Array.isArray(o.results)) throw new Error("unexpected response shape");
      return { rows: o.results, next: o.next_page_url ?? null };
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 5) {
      await new Promise((r) => setTimeout(r, 5000 * attempt));
      continue;
    }
    throw new Error(`HTTP ${res.status}`); // never include the body: it can echo the request
  }
}

// ---- what to import -------------------------------------------------------------------------

interface Job { report: string; scope: string; body: Record<string, unknown>; }

const today = new Date().toISOString().slice(0, 10);
const since = arg("since") ?? "2021-01";
const scoped = { property_visibility: "all", properties: { property_groups_ids: [Number(GROUP)] } };

function months(from: string): { ym: string; first: string; last: string }[] {
  const out: { ym: string; first: string; last: string }[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ny, nm] = today.slice(0, 7).split("-").map(Number);
  while (y < ny || (y === ny && m <= nm)) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    out.push({ ym, first: `${ym}-01`, last });
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

function buildJobs(): Job[] {
  const jobs: Job[] = [];
  // Directories and snapshots: the group filter is applied; scope is empty (content hash gives versions).
  for (const report of ["property_directory", "unit_directory", "rent_roll", "unit_turn_detail", "lease_expiration_detail",
    "loans", "owner_directory", "rentable_items"]) jobs.push({ report, scope: "", body: { ...scoped } });
  jobs.push({ report: "tenant_directory", scope: "", body: { ...scoped, tenant_statuses: "all" } });
  // Without a received range these two return only about the last month.
  jobs.push({ report: "guest_cards", scope: "", body: { ...scoped, received_on_from: `${since}-01`, received_on_to: today } });
  jobs.push({ report: "rental_applications", scope: "", body: { ...scoped, received_on_from: `${since}-01`, received_on_to: today } });
  // Without showing_date_from/to the report returns nothing. Upcoming showings are included, hence the end date ahead.
  const ahead = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
  jobs.push({ report: "showings", scope: "", body: { ...scoped, showing_date_from: `${since}-01`, showing_date_to: ahead } });
  jobs.push({ report: "work_order", scope: "", body: { ...scoped, work_order_statuses: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"], status_date_range_from: `${since}-01`, status_date_range_to: today } });
  // As-of reports: one scope per day imported, so a later run adds a new dated version.
  for (const report of ["aged_receivables_detail"]) jobs.push({ report, scope: today, body: { ...scoped, occurred_on_to: today } });
  jobs.push({ report: "delinquency", scope: today, body: { ...scoped } });
  // Account-wide structure (not filterable): the chart of accounts, needed to read the GL. No people data.
  jobs.push({ report: "chart_of_accounts", scope: "", body: { property_visibility: "all" } });
  // Period reports, one call per month.
  for (const { ym, first, last } of months(since)) {
    jobs.push({ report: "general_ledger", scope: ym, body: { ...scoped, posted_on_from: first, posted_on_to: last } });
    jobs.push({ report: "bill_detail", scope: ym, body: { ...scoped, occurred_on_from: first, occurred_on_to: last } });
    jobs.push({ report: "trial_balance", scope: ym, body: { ...scoped, posted_on_from: first, posted_on_to: last } });
    jobs.push({ report: "income_statement", scope: ym, body: { ...scoped, posted_on_from: first, posted_on_to: last } });
    jobs.push({ report: "annual_budget_comparative", scope: ym, body: { ...scoped, occurred_on_to: ym } });
    // Tenant ledger inputs: opening balance, charges, payments and ending balance per occupancy and
    // account (resident_financial_activity), and each individual payment (receivables_activity).
    jobs.push({ report: "resident_financial_activity", scope: ym, body: { ...scoped, occurred_on_from: first, occurred_on_to: last, tenant_statuses: ["0", "1", "2", "3", "4"] } });
    jobs.push({ report: "receivables_activity", scope: ym, body: { ...scoped, receipt_date_from: first, receipt_date_to: last } });
  }
  const only = arg("only")?.split(",");
  return only ? jobs.filter((j) => only.includes(j.report)) : jobs;
}

// ---- storage ---------------------------------------------------------------------------------

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as Row).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Row)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

const db = new pg.Client({ connectionString: DATABASE_URL });
await db.connect();
let allowedProperties: Set<string> | null = null;

// This script connects as the table owner, which row-level security does not limit: every statement that reads Bronze
// must name the organization. Inserts take it from app.org_id, set here for the whole session.
const chosen = await loadCredentials(db, arg("org"), process.env).catch((e: Error) => fail(e.message));
const ORG = chosen.orgId;
const { subdomain: SUBDOMAIN, clientId, clientSecret } = chosen.credentials;
const AUTH = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
await db.query("select set_config('app.org_id', $1, false)", [ORG]);

async function loadAllowedProperties(): Promise<void> {
  const r = await db.query(
    "select distinct payload->>'property_id' as id from bronze.appfolio_report_rows where report = 'property_directory' and org_id = $1",
    [ORG],
  );
  allowedProperties = new Set(r.rows.map((x: { id: string }) => x.id));
}

async function runJob(job: Job): Promise<{ fetched: number; stored: number; dropped: number }> {
  const run = await db.query(
    "insert into bronze.sync_runs (report, scope, params) values ($1, $2, $3) returning id",
    [job.report, job.scope, JSON.stringify(Object.fromEntries(Object.entries(job.body)))],
  );
  const runId: string = run.rows[0].id;
  let fetched = 0, stored = 0, dropped = 0, pages = 0;
  const seen = new Map<string, number>();
  try {
    let url = `${appfolioOrigin(SUBDOMAIN)}/api/v2/reports/${job.report}.json`;
    let body: unknown = job.body;
    for (;;) {
      const page = await post(url, body, pages === 0);
      pages++;
      fetched += page.rows.length;
      const batch: { h: string; p: Row }[] = [];
      for (const row of page.rows) {
        // Fail closed: a row that names a property outside the Warray group is never written.
        const pid = row.property_id;
        // (property_directory defines the allowed set, so it relies on the server-side group filter.)
        if (job.report !== "property_directory" && allowedProperties && pid !== undefined && pid !== null && !allowedProperties.has(String(pid))) { dropped++; continue; }
        const base = createHash("sha256").update(stable(row)).digest("hex");
        const n = (seen.get(base) ?? 0) + 1; // identical rows inside one scope stay distinct
        seen.set(base, n);
        batch.push({ h: `${base}:${n}`, p: row });
      }
      for (let i = 0; i < batch.length; i += 500) {
        const chunk = batch.slice(i, i + 500);
        await db.query(
          `insert into bronze.appfolio_report_rows (report, scope, row_hash, payload, first_seen_run_id, last_seen_run_id)
           select $1, $2, e->>'h', e->'p', $3, $3 from jsonb_array_elements($4::jsonb) e
           on conflict (org_id, report, scope, row_hash) do update set last_seen_run_id = excluded.last_seen_run_id, last_seen_at = now()`,
          [job.report, job.scope, runId, JSON.stringify(chunk)],
        );
        stored += chunk.length;
      }
      if (!page.next) break;
      url = nextPageUrl(page.next, SUBDOMAIN);
      body = {}; // next_page_url calls take no filters
    }
    await db.query("update bronze.sync_runs set status='ok', finished_at=now(), pages=$2, rows_fetched=$3 where id=$1", [runId, pages, fetched]);
  } catch (e) {
    await db.query("update bronze.sync_runs set status='failed', finished_at=now(), pages=$2, rows_fetched=$3, error=$4 where id=$1",
      [runId, pages, fetched, (e as Error).message]);
    throw e;
  }
  return { fetched, stored, dropped };
}

// ---- main ------------------------------------------------------------------------------------

const jobs = buildJobs();
const resume = process.argv.includes("--resume");
const currentMonth = today.slice(0, 7);
console.log(`${jobs.length} calls planned for ${chosen.slug} (credentials from the ${chosen.source}), property group ${GROUP}${resume ? " (resuming)" : ""}`);
await loadAllowedProperties();
let failures = 0;
for (const [i, job] of jobs.entries()) {
  if (resume && job.scope !== today && job.scope !== currentMonth) {
    const done = await db.query("select 1 from bronze.sync_runs where report=$1 and scope=$2 and status='ok' and (params #>> '{properties,property_groups_ids,0}') is not distinct from $3 and org_id=$4 limit 1", [job.report, job.scope, job.report === "chart_of_accounts" ? null : GROUP, ORG]);
    if (done.rowCount) continue;
  }
  try {
    const r = await runJob(job);
    if (job.report === "property_directory") await loadAllowedProperties();
    if (job.report !== "property_directory" && !allowedProperties?.size) fail("No property_directory rows loaded: refusing to continue without the group's property list.");
    console.log(`[${i + 1}/${jobs.length}] ${job.report} ${job.scope || "-"}: ${r.fetched} rows${r.dropped ? `, ${r.dropped} dropped (other properties)` : ""}`);
  } catch (e) {
    failures++;
    console.error(`[${i + 1}/${jobs.length}] ${job.report} ${job.scope || "-"}: FAILED ${(e as Error).message}`);
  }
}
await db.query("select silver.refresh_all($1)", [ORG]); // this organization's derived tables
await db.end();
console.log(failures ? `done with ${failures} failed calls (re-run with --resume)` : "done");
process.exit(failures ? 1 : 0);
