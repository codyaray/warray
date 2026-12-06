## read-only-clis

Don't say you can't see the data or the database without trying. The tools are on this machine; use them read-only before claiming no access.

- **Local database**: `node --env-file=.env.local scripts/q.ts "<select ...>"` (it refuses anything but a local, read-only connection). `supabase db query` also works, but treat it as read-only unless you are running a reviewed change.
- **AppFolio**: `scripts/appfolio-discover.ts` prints the shape of a report (columns, types, row counts) and never row values. `scripts/appfolio-import.ts` writes only to the local Bronze tables.
- **GitHub**: `gh` (`github-cli.md`).

**Limits**: read only. Never write to AppFolio, never point these scripts at a non-local database, never print credentials, and don't paste row-level results into the repo (`public-repo-hygiene.md`).
