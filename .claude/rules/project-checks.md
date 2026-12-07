## project-checks

What "ready" means in REAM. The shared rules (`ship-via-pr.md`, `tests-with-every-change.md`) point here.

- `pnpm typecheck` and `pnpm test:unit` pass.
- Coverage holds: `pnpm test:coverage`, commit, then `node scripts/coverage-report.ts --suite unit=coverage/unit --patch-base origin/main` (new lines at 80%, floors in `config/coverage.json`). CI runs the same (`.github/workflows/test.yml`; `db.yml` runs the pgTAP tests).
- `pnpm hub:drift` reports no unexplained drift if you touched a file copied from Hub (`docs/HUB_SHARING.md`, `config/hub-shared.json`).
- A migration is applied locally with `supabase migration up` (never `db reset`), then the new views are checked with a read-only query: `node --env-file=.env.local scripts/q.ts "<select ...>"`. Run `select silver.refresh_all()` after a migration or import that changes derived tables.
- `supabase/tests/database/tenancy.test.sql` passes after a migration (organization isolation).
- A metric or view that reads AppFolio data is checked against AppFolio's own report where one exists (`verify-against-prod.md`), and its definition is in `docs/METRICS.md`.
- Shared files come from dev-kit and the `Sync dev-kit` workflow keeps them current: change them there, not here. `node ~/git/codyaray/dev-kit/scripts/sync.mjs . --check` shows drift.
- `main` is protected: ship through a PR (`ship-via-pr.md`). It merges by itself once `Test and coverage` and `Migrations and pgTAP` pass (`config/github.json`).
