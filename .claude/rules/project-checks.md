## project-checks

What "ready" means in REAM. The shared rules (`ship-via-pr.md`, `tests-with-every-change.md`) point here.

- `pnpm typecheck` and `pnpm test:unit` pass.
- Coverage holds: `pnpm test:coverage`, commit, then `node scripts/coverage-report.ts --suite unit=coverage/unit --patch-base origin/main` (new lines at 80%, floors in `config/coverage.json`). CI runs the same (`.github/workflows/test.yml`; `db.yml` runs the pgTAP tests).
- `pnpm hub:drift` reports no unexplained drift if you touched a file copied from Hub (`docs/HUB_SHARING.md`, `config/hub-shared.json`).
- A migration is applied locally with `supabase migration up` (never `db reset`), then the new views are checked with a read-only query: `node --env-file=.env.local scripts/q.ts "<select ...>"`. Run `select silver.refresh_all()` after a migration or import that changes derived tables.
- `supabase/tests/database/tenancy.test.sql` passes after a migration (organization isolation).
- A metric or view that reads AppFolio data is checked against AppFolio's own report where one exists (`verify-against-prod.md`), and its definition is in `docs/METRICS.md`.
- `node ~/git/codyaray/claude-rules/scripts/sync.mjs . --check` reports the shared rules in sync.
- **Until `main` has branch protection, commit straight to `main`** (the owner's decision, 2026-12-06); this overrides `ship-via-pr.md`. Commit with explicit paths, then `git push origin HEAD:main`. If the push is rejected, `git fetch` and rebase on `origin/main`; never force-push. Then watch the CI run on `main` (`ship-via-pr.md` step 7). Once branch protection exists, delete this bullet and ship through PRs.
