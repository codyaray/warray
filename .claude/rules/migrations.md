---
paths:
  - "supabase/migrations/**"
---

## migrations

- Apply with `supabase migration up`, never `supabase db reset` (it wipes the imported data, which takes a long time to re-import).
- File names are `<14-digit timestamp>_<name>.sql`, newer than the latest one, no duplicates.
- **A view that other views read from can't change its columns in place.** `create or replace view` may only append columns at the end with the same types; otherwise drop and recreate the dependents (derived tables included), then refresh with `select silver.refresh_all()`.
- **Every organization's rows stay its own** (`20261207010000_organizations_and_roles.sql`):
  - Every view in `bronze`, `silver`, `gold` or `app` is `with (security_invoker = true)`, **including in `create or replace view`, which otherwise drops it**.
  - Every table has `org_id uuid not null default app.current_org_id()`, row-level security and the `org_isolation` policy; unique keys include `org_id`.
  - Grant `ream_app` what the app needs on anything new; nothing is granted automatically.
  - **Every view in `bronze`, `silver` or `gold` exposes `org_id`, and every join, `group by`, window partition, `distinct on` and subquery includes it.** AppFolio ids repeat across accounts, so row-level security must not be the only thing keeping rows apart.
  - Extend `supabase/tests/database/tenancy.test.sql`, and give a new view or report rows in `tenancy_views.test.sql`. The app refuses to start while `app.tenancy_violations()` returns rows.
- **Heavy views become derived tables, not materialized views** (which cannot have row-level security): a `<name>_source` view ending in `org_id`, a `<name>` table with the same columns in the same order, grants to `ream_worker` (insert, delete, maintain), and a row in `silver.derived_tables` giving its rebuild order.
- **Migrations hold schema and definitions, never data about real properties** (`public-repo-hygiene.md`). Tables for local settings are created empty; values are entered in the app or by a local statement.
- Follow `postgres-sql-style-guide.mdc` and `create-migration.mdc`.
