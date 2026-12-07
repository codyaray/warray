# REAM

Internal real estate management and analytics for Warray Ventures; AppFolio stays the system of record and is read-only. Read `AGENTS.md` (Next.js notes), `docs/ARCHITECTURE_PROPOSAL.md` and `docs/HUB_SHARING.md` first.

Archiving a Paseo worktree prunes its finished branches (`paseo.json`; the teardown and its two scripts come from the shared repo too). Standing rules are in `.claude/rules/`: shared rules and bundles copied from `~/git/codyaray/claude-rules` (listed in `.claude/shared-rules.json`; `node ~/git/codyaray/claude-rules/scripts/sync.mjs . --check` shows drift), plus REAM's own (`project-checks.md`, `repo-data.md`, migrations, AppFolio verification). Change a shared rule in that repo, not here. The ones that matter most:
- **Public repo, private data.** No AppFolio data, ids, names or credentials in the repo; the database holds them (`public-repo-hygiene.md`).
- **No hardcoded config** (`no-hardcoded-config.md`).
- **Local database, `supabase migration up`, never `db reset`** (`migrations.md`); reads through `scripts/q.ts`.
- **Reuse before writing**, and keep Hub-copied files identical (`reuse-ui-components.md`, `pnpm hub:drift`).
- **Commit with explicit paths; ship through a PR** once there is a remote (`ship-via-pr.md`).
