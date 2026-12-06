---
paths:
  - "supabase/migrations/**"
---

## migrations

- Apply with `supabase migration up`, never `supabase db reset` (it wipes the imported data, which takes a long time to re-import).
- File names are `<14-digit timestamp>_<name>.sql`, newer than the latest one, no duplicates.
- **A view that other views read from can't change its columns in place.** `create or replace view` may only append columns at the end with the same types; otherwise drop and recreate the dependents (materialized views included), then refresh with `select silver.refresh_all()`. Add any new materialized view to `silver.refresh_all()`.
- **Heavy views are materialized**: a plain view over the raw JSON re-parses it on every read and pages go from milliseconds to many seconds. If a page waits on a view, materialize it and index it.
- **Migrations hold schema and definitions, never data about real properties** (`public-repo-hygiene.md`). Tables for local settings are created empty; values are entered in the app or by a local statement.
- Follow `postgres-sql-style-guide.mdc` and `create-migration.mdc`.
