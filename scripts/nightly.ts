// The nightly import: every organization with saved AppFolio credentials, every property group it has, one at a time.
// The database, the importer, the log and the notification are passed in, so tests fake them. See scripts/nightly-import.ts.

import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { DEFAULT_SINCE, LOCKED_EXIT, LOCKED_MESSAGE, MONTHLY_REPORTS, months, type Db } from "./import-plan.ts";

export interface NightlyOptions {
  /** Months of the monthly reports an ordinary night asks for, this one included. */
  months: number;
  /** A group gets its full history when some older month has not worked for this many days. */
  fullEveryDays: number;
  /** Passed to every run when set: it also moves the start of work_order and the leasing reports. */
  since?: string;
  full: boolean;
  allowRemote: boolean;
  /** Only this organization (by id), for an import started from the app. */
  orgId?: string;
}

export const DEFAULTS = { months: 3, fullEveryDays: 7 };

/** Options shared by the nightly script and the installer, which hands them on. */
export function parseOptions(argv: string[]): NightlyOptions {
  const value = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i > -1 ? (argv[i + 1] ?? "") : undefined;
  };
  const count = (name: string, fallback: number) => {
    const v = value(name);
    if (v === undefined) return fallback;
    if (!/^[1-9]\d*$/.test(v)) throw new Error(`--${name} takes a whole number, 1 or more`);
    return Number(v);
  };
  const since = value("since");
  if (since !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(since)) throw new Error("--since takes a month, YYYY-MM");
  const orgId = value("org-id");
  if (orgId !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orgId)) throw new Error("--org-id takes an organization id");
  return {
    months: count("months", DEFAULTS.months),
    fullEveryDays: count("full-every-days", DEFAULTS.fullEveryDays),
    since,
    full: argv.includes("--full"),
    allowRemote: argv.includes("--allow-remote"),
    orgId,
  };
}

// ---- what to run -------------------------------------------------------------------------------

export interface Target { org: string; group: string; full: boolean; }

/**
 * A full run is due when any month older than the nightly ones has no successful run lately. Read from the database, so
 * nothing has to be remembered between nights and a full run that partly failed is tried again the next night.
 */
async function fullIsDue(db: Db, orgId: string, group: string, today: string, o: NightlyOptions): Promise<boolean> {
  const older = months(o.since ?? DEFAULT_SINCE, today).slice(0, -o.months).map((m) => m.ym);
  if (!older.length) return false;
  // Half a day of slack: last week's run finished a little after tonight's start time.
  const { rows } = await db.query(
    `select count(distinct (report, scope))::int as n from bronze.sync_runs
     where org_id = $1 and params #>> '{properties,property_groups_ids,0}' = $2 and status = 'ok'
       and report = any($3) and scope = any($4)
       and finished_at > now() - make_interval(days => $5) + interval '12 hours'`,
    [orgId, group, MONTHLY_REPORTS, older, o.fullEveryDays],
  );
  return rows[0].n < older.length * MONTHLY_REPORTS.length;
}

export async function planNight(db: Db, today: string, o: NightlyOptions): Promise<{ targets: Target[]; withoutGroups: string[] }> {
  // Which organizations have credentials, never the credentials: the importer reads its own.
  const orgs = (await db.query(
    "select o.id, o.slug from app.orgs o where exists (select 1 from app.appfolio_credentials c where c.org_id = o.id) order by o.slug",
  )).rows.filter((r: { id: string }) => !o.orgId || r.id === o.orgId) as { id: string; slug: string }[];
  const targets: Target[] = [];
  const withoutGroups: string[] = [];
  for (const org of orgs) {
    const groups = (await db.query("select group_id from app.property_groups where org_id = $1 order by group_id", [org.id])).rows;
    if (!groups.length) withoutGroups.push(org.slug);
    for (const { group_id } of groups) {
      const group = String(group_id);
      targets.push({ org: org.slug, group, full: o.full || (await fullIsDue(db, org.id, group, today, o)) });
    }
  }
  return { targets, withoutGroups };
}

export const importArgs = (t: Target, o: NightlyOptions): string[] => [
  "--org", t.org,
  "--group", t.group,
  ...(t.full ? [] : ["--months", String(o.months)]),
  ...(o.since ? ["--since", o.since] : []),
  ...(o.allowRemote ? ["--allow-remote"] : []),
];

// ---- what happened -----------------------------------------------------------------------------

export interface Summary { calls: number; rows: number; failed: string[]; problem: string | null; }

const KNOWN_ERRORS = /^(HTTP \d{3}|fetch failed|unexpected response shape|The operation was aborted due to timeout)$/;
// Messages the importer writes itself, none of which carries data from a row or a credential.
const KNOWN_STOPS = [/^Vault cannot decrypt/, /^The saved AppFolio credentials of /, /^No property_directory rows loaded/, /^DATABASE_URL is /];

/**
 * Counts from the importer's output. Nothing else is copied into the log: a database error can quote the value it
 * choked on.
 */
export function summarize(code: number | null, output: string): Summary {
  const s: Summary = { calls: 0, rows: 0, failed: [], problem: null };
  for (const line of output.split("\n")) {
    const call = /^\[\d+\/\d+\] (\w+) (\S+): (?:(\d+) rows|FAILED (.*))/.exec(line);
    if (!call) continue;
    const [, report, scope, rows, error] = call;
    s.calls++;
    if (rows !== undefined) s.rows += Number(rows);
    else s.failed.push(`${report} ${scope} (${KNOWN_ERRORS.test(error) ? error : "error"})`);
  }
  if (code === LOCKED_EXIT) s.problem = LOCKED_MESSAGE;
  else if (code !== 0 && !s.failed.length) {
    const known = output.split("\n").find((l) => KNOWN_STOPS.some((k) => k.test(l)));
    s.problem = known ?? `the importer stopped (exit ${code}); run it by hand to see why`;
  }
  return s;
}

function describe(t: Target, s: Summary): string {
  const name = `${t.org} group ${t.group} (${t.full ? "full history" : "recent months"})`;
  const counts = `${s.calls} calls, ${s.rows} rows`;
  const more = s.failed.length > 10 ? `, and ${s.failed.length - 10} more` : "";
  if (s.failed.length) return `${name}: FAILED ${s.failed.length} of ${counts}: ${s.failed.slice(0, 10).join(", ")}${more}`;
  if (s.problem) return `${name}: FAILED after ${counts}: ${s.problem}`;
  return `${name}: ok, ${counts}`;
}

export interface NightlyDeps {
  plan: () => Promise<{ targets: Target[]; withoutGroups: string[] }>;
  runImport: (args: string[]) => Promise<{ code: number | null; output: string }>;
  log: (line: string) => void;
  notify: (message: string) => void;
}

/** Returns the exit status: 0 only if every group of every organization was imported without a failed call. */
export async function runNightly(deps: NightlyDeps, o: NightlyOptions): Promise<number> {
  const failed = (logged: string, told = logged) => {
    deps.log(logged);
    deps.notify(told);
    return 1;
  };
  let plan: Awaited<ReturnType<NightlyDeps["plan"]>>;
  try {
    plan = await deps.plan();
  } catch (e) {
    const { code, message } = e as { code?: string; message?: string };
    return failed(
      `FAILED to read the database: ${[code, message].filter(Boolean).join(" ")}`,
      "Nightly import could not reach the database. Is Supabase running?",
    );
  }
  for (const org of plan.withoutGroups) deps.log(`${org}: skipped, no property groups (app.property_groups)`);
  if (!plan.targets.length) return failed("FAILED: nothing to import (no organization with saved credentials and a property group)");

  deps.log(`start: ${plan.targets.length} property groups`);
  let bad = 0;
  for (const target of plan.targets) {
    let summary: Summary;
    try {
      const { code, output } = await deps.runImport(importArgs(target, o));
      summary = summarize(code, output);
    } catch (e) {
      summary = { calls: 0, rows: 0, failed: [], problem: `could not start the importer: ${(e as { code?: string }).code ?? "error"}` };
    }
    if (summary.failed.length || summary.problem) bad++;
    deps.log(describe(target, summary));
  }
  const total = `${bad} of ${plan.targets.length} property groups failed`;
  if (bad) return failed(`done: ${total}`, `Nightly import: ${total}. See .local-data/nightly-import.log.`);
  deps.log("done: ok");
  return 0;
}

// ---- log and notification ----------------------------------------------------------------------

export const LOG_MAX_BYTES = 1_000_000;

/** Keeps the log and one older copy, so it never grows past about twice `maxBytes`. */
export function rotate(path: string, maxBytes = LOG_MAX_BYTES): void {
  try {
    if (statSync(path).size >= maxBytes) renameSync(path, `${path}.1`);
  } catch (e) {
    if ((e as { code?: string }).code !== "ENOENT") throw e;
  }
}

export function appendLog(path: string, line: string, maxBytes = LOG_MAX_BYTES): void {
  mkdirSync(dirname(path), { recursive: true });
  rotate(path, maxBytes);
  appendFileSync(path, `${new Date().toISOString()} ${line}\n`);
}

type Exec = (file: string, args: string[]) => void;

/** A macOS notification; elsewhere nothing, and the exit status is the signal. The text goes as arguments, not code. */
export function notifyMac(message: string, exec: Exec, platform: string = process.platform): void {
  if (platform !== "darwin") return;
  try {
    exec("/usr/bin/osascript", ["-e", "on run argv", "-e", 'display notification (item 1 of argv) with title "REAM"', "-e", "end run", message]);
  } catch {
    // A notification that cannot be shown must not hide the failure it reports.
  }
}
