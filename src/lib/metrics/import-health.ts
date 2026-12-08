import { query } from "@/lib/db";

/** Imports run nightly, so a day and a half without a successful call means a night was missed. */
export const STALE_AFTER_HOURS = 36;

export type ImportHealth = {
  last_ok: string | null;
  stale: boolean;
  /** Reports whose latest call failed for some property group (monthly reports: for some month). */
  failed: string[];
};

// A failure counts until the same report, group and month works again. Snapshot and as-of reports have no month, so any
// later success clears them. "superseded" marks, by hand, a failed run of something no longer imported.
export async function importHealth(): Promise<ImportHealth> {
  const [row] = await query<ImportHealth>(`
    with latest as (
      select distinct on (org_id, report, params #>> '{properties,property_groups_ids,0}', case when scope ~ '^[0-9]{4}-[0-9]{2}$' then scope else '' end)
             report, status, error
      from bronze.sync_runs
      where status <> 'running'
      order by org_id, report, params #>> '{properties,property_groups_ids,0}', case when scope ~ '^[0-9]{4}-[0-9]{2}$' then scope else '' end, id desc
    ), ok as (
      select max(finished_at) as at from bronze.sync_runs where status = 'ok'
    )
    select to_char(ok.at at time zone 'UTC', 'YYYY-MM-DD HH24:MI "UTC"') as last_ok,
           coalesce(ok.at < now() - make_interval(hours => $1), true) as stale,
           array(select distinct report from latest where status = 'failed' and coalesce(error, '') not like 'superseded%' order by report) as failed
    from ok`, [STALE_AFTER_HOURS]);
  return row;
}
