// Read-only discovery of the AppFolio Reports API.
//
// Prints the SHAPE of a report (column names, inferred types, row counts, paging, timing),
// never row values, and writes nothing to disk. Run it with the env file loaded by Node:
//
//   node --env-file=.env.local scripts/appfolio-discover.ts groups [--match warray] [--org <slug>]
//   node --env-file=.env.local scripts/appfolio-discover.ts probe rent_roll --group <id>
//   node --env-file=.env.local scripts/appfolio-discover.ts probe general_ledger --group <id> \
//        --from 2026-11-01 --to 2026-11-30
//
// Only POST requests to /api/v2/reports/<name>.json are made (that is how reports are read;
// it changes nothing in AppFolio). Credentials are never printed. They are the organization's saved ones, read from the
// database (DATABASE_URL). With one organization and none saved, those in the environment are used: add
// --env-file=.env.prod BEFORE .env.local.

import pg from "pg";
import { appfolioOrigin, loadCredentials, nextPageUrl } from "../src/lib/appfolio-credentials.ts";

// The documented limit (unofficial source) is 7 requests per 15 seconds: stay under it.
const MIN_GAP_MS = 2300;
const MAX_PAGES = 2; // enough to learn the paging shape without pulling a whole report
const REPORT_NAME = /^[a-z0-9_]+$/;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

const DATABASE_URL = process.env.DATABASE_URL ?? "";
if (!DATABASE_URL) fail("DATABASE_URL is missing (add --env-file=.env.local).");
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(DATABASE_URL) && !process.argv.includes("--allow-remote")) {
  fail("DATABASE_URL is not local. Pass --allow-remote to read credentials from a hosted database.");
}
const db = new pg.Client({ connectionString: DATABASE_URL });
await db.connect();
const chosen = await loadCredentials(db, arg("org"), process.env).catch((e: Error) => fail(e.message));
await db.end();
console.log(`Credentials of ${chosen.slug}, from the ${chosen.source}.`);

const { subdomain: SUBDOMAIN, clientId, clientSecret } = chosen.credentials;
const AUTH = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`;
const BASE = appfolioOrigin(SUBDOMAIN);

let lastCall = 0;
async function throttle(): Promise<void> {
  const wait = lastCall + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
}

interface Page {
  status: number;
  ms: number;
  rows: Record<string, unknown>[];
  next: string | null;
  headers: Record<string, string>;
  note?: string;
}

async function post(url: string, body: unknown): Promise<Page> {
  await throttle();
  const started = Date.now();
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: AUTH, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const ms = Date.now() - started;
  // Keep only headers that describe limits, never anything that could echo credentials.
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => {
    if (/rate|limit|retry|remaining|reset/i.test(k)) headers[k] = v;
  });
  if (!res.ok) {
    // The body of an error can echo the request; report status only.
    return { status: res.status, ms, rows: [], next: null, headers, note: `HTTP ${res.status}` };
  }
  const json: unknown = await res.json();
  if (Array.isArray(json)) return { status: res.status, ms, rows: json as Record<string, unknown>[], next: null, headers };
  const obj = json as { results?: unknown; next_page_url?: string | null };
  const rows = Array.isArray(obj.results) ? (obj.results as Record<string, unknown>[]) : [];
  return {
    status: res.status,
    ms,
    rows,
    next: typeof obj.next_page_url === "string" ? obj.next_page_url : null,
    headers,
    note: Array.isArray(obj.results) ? undefined : `unexpected top-level keys: ${Object.keys(obj).join(", ")}`,
  };
}

function reportUrl(report: string): string {
  if (!REPORT_NAME.test(report)) fail(`Bad report name: ${report}`);
  return `${BASE}/api/v2/reports/${report}.json`;
}

/** Type of a value without revealing it. */
function kind(value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  if (Array.isArray(value)) return "array";
  if (typeof value === "object") return "object";
  const s = String(value);
  if (/^-?\d+\.\d{2}$/.test(s)) return "money-string";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return "date";
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return "datetime";
  if (/^-?\d+$/.test(s)) return "int-string";
  return "text";
}

function describe(rows: Record<string, unknown>[]): void {
  const cols = new Map<string, { kinds: Set<string>; empty: number }>();
  for (const row of rows) {
    for (const [k, v] of Object.entries(row)) {
      const c = cols.get(k) ?? { kinds: new Set<string>(), empty: 0 };
      const t = kind(v);
      if (t === "empty") c.empty++;
      else c.kinds.add(t);
      cols.set(k, c);
    }
  }
  for (const [name, c] of [...cols].sort((a, b) => a[0].localeCompare(b[0]))) {
    const types = c.kinds.size ? [...c.kinds].join("|") : "empty";
    console.log(`  ${name.padEnd(40)} ${types.padEnd(24)} empty ${c.empty}/${rows.length}`);
  }
}

async function groups(): Promise<void> {
  const page = await post(reportUrl("property_group_directory"), { property_visibility: "all" });
  console.log(`property_group_directory: HTTP ${page.status}, ${page.rows.length} rows, ${page.ms} ms`);
  if (page.note) console.log(`  note: ${page.note}`);
  if (!page.rows.length) return;
  console.log("Columns:");
  describe(page.rows);
  // One row per (property, group): collapse to distinct groups, with how many properties each holds.
  const idKey = "property_group_id";
  const nameKey = "property_group_name";
  if (!(idKey in page.rows[0]) || !(nameKey in page.rows[0])) {
    console.log("\nNo property_group_id / property_group_name columns; pick them from the column list above.");
    return;
  }
  const match = arg("match")?.toLowerCase();
  const distinct = new Map<string, { id: string; name: string; properties: Set<string> }>();
  for (const r of page.rows) {
    const key = `${String(r[idKey])}|${String(r[nameKey])}`;
    const g = distinct.get(key) ?? { id: String(r[idKey]), name: String(r[nameKey]), properties: new Set<string>() };
    g.properties.add(String(r.property_id));
    distinct.set(key, g);
  }
  const all = [...distinct.values()];
  const shown = match ? all.filter((g) => g.name.toLowerCase().includes(match)) : all;
  console.log(`\n${all.length} distinct groups; showing ${shown.length}${match ? ` matching "${match}"` : ""} (id, properties, name):`);
  for (const g of shown) console.log(`  ${g.id}\t${g.properties.size}\t${g.name}`);
}

async function probe(report: string): Promise<void> {
  const group = arg("group");
  const from = arg("from");
  const to = arg("to");
  const asOf = arg("as-of");
  const body: Record<string, unknown> = { property_visibility: "all" };
  if (group) body.properties = { property_groups_ids: [group] };
  else console.warn("WARNING: no --group given, so this reads the whole account. Pass --group <id>.");
  // Parameter names differ per report; these are the common ones. Pass others with --param k=v.
  if (from) body.posted_on_from = from;
  if (to) body.posted_on_to = to;
  if (asOf) body.occurred_on_to = asOf;
  for (const kv of process.argv.filter((a, i, all) => all[i - 1] === "--param")) {
    const [k, ...rest] = kv.split("=");
    const v = rest.join("=");
    body[k] = /^[\[{]/.test(v) ? JSON.parse(v) : v; // arrays and objects as JSON
  }
  console.log(`Request keys: ${Object.keys(body).join(", ")}`);

  let url = reportUrl(report);
  let total = 0;
  for (let n = 1; n <= MAX_PAGES; n++) {
    const page = await post(url, n === 1 ? body : {});
    console.log(`\nPage ${n}: HTTP ${page.status}, ${page.rows.length} rows, ${page.ms} ms`);
    if (Object.keys(page.headers).length) console.log(`  limit headers: ${JSON.stringify(page.headers)}`);
    if (page.note) console.log(`  note: ${page.note}`);
    if (n === 1 && page.rows.length) {
      console.log("Columns:");
      describe(page.rows);
    }
    total += page.rows.length;
    if (!page.next) break;
    url = nextPageUrl(page.next, SUBDOMAIN);
    if (n === MAX_PAGES) console.log(`  more pages exist (next_page_url present); stopped after ${MAX_PAGES}`);
  }
  console.log(`\nRows seen: ${total}`);
}

const [command, report] = process.argv.slice(2);
if (command === "groups") await groups();
else if (command === "probe" && report) await probe(report);
else fail("Usage: appfolio-discover.ts groups | probe <report_name> [--org slug] [--group id] [--from d] [--to d] [--as-of d] [--param k=v]");
