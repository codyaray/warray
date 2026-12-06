## project-checks

What "ready" means in REAM. The shared rules (`ship-via-pr.md`, `tests-with-every-change.md`) point here.

- `pnpm typecheck` and `pnpm test:unit` pass.
- `pnpm hub:drift` reports no unexplained drift if you touched a file copied from Hub (`docs/HUB_SHARING.md`, `config/hub-shared.json`).
- A migration is applied locally with `supabase migration up` (never `db reset`), then the new views are checked with a read-only query: `node --env-file=.env.local scripts/q.ts "<select ...>"`. Run `select silver.refresh_all()` after a migration or import that changes materialized views.
- A metric or view that reads AppFolio data is checked against AppFolio's own report where one exists (`verify-against-prod.md`), and its definition is in `docs/METRICS.md`.
- `node ~/git/codyaray/claude-rules/scripts/sync.mjs . --check` reports the shared rules in sync.
- No remote or CI exists yet (`docs/TODO.md`): commit on the working branch with explicit paths.
