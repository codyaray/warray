import Link from "next/link";
import { Callout, Card, DataTable, Tile } from "@/components/ui";
import { requirePermission } from "@/lib/auth/session";
import { query } from "@/lib/db";
import { fmt } from "@/lib/format";
import { importIsRunning } from "@/lib/import-lock";
import { inOrg } from "@/lib/db-core";
import AutoRefresh from "./AutoRefresh";
import { runImport } from "./actions";

export const dynamic = "force-dynamic";

type RunRow = { report: string; scope: string; status: string; rows_fetched: number; started: string; seconds: number | null };

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const { orgId } = await requirePermission("data.import");
  const { result } = await searchParams;
  const [running, runs, summary] = await Promise.all([
    inOrg("read", orgId, importIsRunning),
    query<RunRow>(`
      select report, scope, status, rows_fetched,
             to_char(started_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS') as started,
             round(extract(epoch from finished_at - started_at))::int as seconds
      from bronze.sync_runs order by id desc limit 30`),
    query<{ last_ok: string | null; failed_last_day: number; ok_last_day: number }>(`
      select to_char(max(finished_at) filter (where status = 'ok') at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as last_ok,
             (count(*) filter (where status = 'failed' and started_at > now() - interval '1 day'))::int as failed_last_day,
             (count(*) filter (where status = 'ok' and started_at > now() - interval '1 day'))::int as ok_last_day
      from bronze.sync_runs`),
  ]);
  const s = summary[0];
  return (
    <>
      <div className="page-head"><h1>Import data</h1></div>
      <p className="sub">
        Pull the latest from AppFolio into REAM. AppFolio is only read, never changed. <Link href="/data" className="row-link">Data coverage</Link>
      </p>
      {running && <AutoRefresh />}
      {result === "started" && <Callout><b>Import started.</b> It runs in the background; this page updates as calls finish.</Callout>}
      {result === "busy" && <Callout><b>Not started.</b> An import is already running (AppFolio refuses two at once).</Callout>}
      <div className="tiles" style={{ marginTop: 8 }}>
        <Tile label="Import" value={running ? "Running" : "Idle"} note={running ? "Updating every few seconds" : "Nothing is running"} />
        <Tile label="Last successful call" value={s?.last_ok ? `${s.last_ok} UTC` : "never"} note={`${fmt(s?.ok_last_day, "num")} ok in the last day`} />
        <Tile label="Failed calls, last day" value={fmt(s?.failed_last_day, "num")} note={s?.failed_last_day ? "Run it again to retry them" : "None"} />
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="Update now" desc="Imports the last few months for every property group, like the nightly run. A full import takes much longer.">
          <div className="form-grid">
            <form action={runImport}>
              <input type="hidden" name="mode" value="recent" />
              <button type="submit" className="btn" disabled={running}>{running ? "Import running…" : "Pull latest from AppFolio"}</button>
            </form>
            <form action={runImport}>
              <input type="hidden" name="mode" value="full" />
              <button type="submit" className="btn" disabled={running}>Reload full history</button>
            </form>
          </div>
        </Card>
        <Card title="Recent calls" desc="The newest 30 calls to AppFolio, newest first.">
          <DataTable rows={runs} columns={[
            { key: "started", label: "Started (UTC)" }, { key: "report", label: "Report" }, { key: "scope", label: "Period" },
            { key: "status", label: "Status" },
            { key: "rows_fetched", label: "Rows", numeric: true, format: (v: number) => fmt(v, "num") },
            { key: "seconds", label: "Seconds", numeric: true, format: (v: number | null) => (v === null ? "" : String(v)) }]} />
        </Card>
      </div>
    </>
  );
}
