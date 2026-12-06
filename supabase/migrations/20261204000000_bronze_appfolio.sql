-- Bronze: raw AppFolio Reports API rows, kept exactly as received.
-- Table owner / service role only: no grants to anon or authenticated, RLS on with no policies.
create schema if not exists bronze;
revoke all on schema bronze from anon, authenticated;

create table bronze.sync_runs (
  id            bigint generated always as identity primary key,
  report        text        not null,
  scope         text        not null default '',  -- period or as-of date the call covered
  params        jsonb       not null,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  status        text        not null default 'running' check (status in ('running', 'ok', 'failed')),
  pages         integer     not null default 0,
  rows_fetched  integer     not null default 0,
  error         text
);

-- One row per distinct source row. Re-importing the same row only moves last_seen_*,
-- so first/last seen give the period during which AppFolio reported that exact content.
create table bronze.appfolio_report_rows (
  id                bigint generated always as identity primary key,
  report            text        not null,
  scope             text        not null default '',
  row_hash          text        not null,
  payload           jsonb       not null,
  first_seen_run_id bigint      not null references bronze.sync_runs (id),
  last_seen_run_id  bigint      not null references bronze.sync_runs (id),
  first_seen_at     timestamptz not null default now(),
  last_seen_at      timestamptz not null default now(),
  unique (report, scope, row_hash)
);
create index appfolio_report_rows_report_idx on bronze.appfolio_report_rows (report, scope);

alter table bronze.sync_runs enable row level security;
alter table bronze.appfolio_report_rows enable row level security;
revoke all on bronze.sync_runs, bronze.appfolio_report_rows from anon, authenticated;
