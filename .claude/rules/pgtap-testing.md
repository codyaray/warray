---
paths:
  - "supabase/**"
---

## pgtap-testing

Anything only observable in the database (row-level security, grants, `security definer` functions, triggers, views that compute a figure) gets a pgTAP test in `supabase/tests/database/*.test.sql`, run with `supabase test db`.

- Wrap each file in `begin; ... rollback;` and keep `plan(N)` equal to the assertions that run.
- Assert as the role the app uses, not only as the owner, including what that role must **not** see or change.
- Scope counts to rows the test created: the local database holds real data and leftovers.
