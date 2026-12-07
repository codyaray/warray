---
paths:
  - "src/**"
  - "tests/**"
  - "supabase/**"
---

## project-testing

What REAM adds to the shared testing rules (`testing-requirements.md`, `nextjs-testing.md`, `pgtap-testing.md`).

**Must be tested**
- **Money and metric calculations**: against round made-up amounts, to the cent, including zero and missing inputs. Definitions are in `docs/METRICS.md`.
- **Organization isolation**: a new table or view holding organization data gets an assertion that another organization sees none of it (`supabase/tests/database/tenancy*.test.sql`).
- **Role permissions**: a new page or action is covered for a role that may not use it (`tests/lib/auth/`).
- **Reading AppFolio data**: parsing and import logic, with made-up rows. Never a live AppFolio call.

**Patterns**
- Page tests mock `@/lib/auth/session` and the `@/lib/metrics/*` module the page reads: see `tests/components/pages/job-detail.test.tsx`.
- Unit tests run in a time zone far from UTC (`config/vitest.mts`).

**First property-test candidates**: FIFO payment allocation, period parsing, money and date parsing of AppFolio rows.
