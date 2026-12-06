## verify-against-prod

The local database is a copy of what was imported from AppFolio, which is the system of record. It can be stale (the last import), partial (one property group, or a run that failed halfway) or mis-grouped, and plans built on an assumption about it break when the source differs. Check before you build on a claim about the data.

- **Check the import first.** `bronze.sync_runs` says which reports and months were imported for which property group and when. A failed or skipped call (`--resume` reports `FAILED`) leaves a gap that looks like real zeros. The silver materialized views (`silver.gl_lines`, `silver.accounts`, `silver.occupancies`, `gold.jobs`) are stale until `select silver.refresh_all()`.
- **Compare with AppFolio's own reports** where you can: rent roll counts, aged receivables, trial balance. A ledger figure that disagrees with AppFolio's report is a bug in our reading of it, until proven otherwise.
- **Read only.** Reports API calls are POSTs that change nothing, but never run two importers or probes at once (the API returns 429), and never write to AppFolio. Local SQL is read-only through `scripts/q.ts`; writes go through migrations or the app's own forms.
- **The repo is public**: use results to decide and to report counts and shapes, not to paste rows (`public-repo-hygiene.md`).
