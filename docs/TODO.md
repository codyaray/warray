# TODO

Things decided against or deferred, so they are not lost. See `.claude/rules/defer-to-todo.md`.

## Data
- Lead and application history is only about one month deep; find the AppFolio parameters for full history.
- Building-level cash is pooled across buildings (bills are paid from one building's account for another); there is no bank-statement source.
- Loan balances, prepayment dates and a refinance rate are entered by hand on `/inputs`; until then debt screens use implied values.
- Lender escrow is the ledger total of account 6124 and ignores tax and insurance the lender paid but nobody booked; add an input for the lender-statement balance.
- Bills with no work order (`/jobs/no-work-order`): confirm with AppFolio whether work orders exist for the large electric, HVAC and unit-turn bills.

## Metrics
- Decide whether the 2025 renovation spend counts as capital or operating for NOI and DSCR (Jobs can tag it capital; the P&L books it as AppFolio does).
- Economic occupancy counts garage and parking units as units; exclude them like the building unit counts do.
- Suggested jobs are grouped by month, so a job that spans two months shows twice; merge them.
- Parking: compare listed rent of rented items with ledger account 4108 each month.

- Returns: depreciation is straight-line on the purchase price (no later capital additions, cost segregation or bonus depreciation) unless the annual figure is entered; after-sale returns (selling costs, recapture, IRR) are not computed.
- Returns: equity is today's even when Cash flow shows a past period; keeping a history of values and balances would allow return on average equity and measured appreciation.
- One loan shows interest but no principal in the last 12 months; confirm whether it is interest-only or booked wholly as interest.

## UI
- The Portfolio schedule links to `/portfolio/sreo.csv`, which has no route; build it or remove the link.
- Apply the global period picker to the dashboards, ledger and Jobs; only the cash, P&L and cash-flow pages use it now.
- Monthly charts on P&L, Cash flow and Cash always show the last 24 months, whatever period is picked; an older range changes the totals and tables only. Needs the trend queries to take the period.
- Extend the trace guide to rent collected / scheduled, DSCR and occupancy tiles.

## Access
- **Sign-in is not built.** Roles and organizations are enforced, but identity is the local operator or `REAM_DEV_USER_EMAIL` (`src/lib/auth/session.ts`). Do not deploy until this exists.
- Property-level grants: a member sees every property in their organization. Forte staff were to be limited to one property group.
- Column-level limits: "no contact PII" for asset managers and accountants is not enforced (no page shows contact details today).
- Role matrix (`src/lib/auth/permissions.ts`) is the draft from the architecture doc: confirm that property managers see no financials and leasing agents see no residents.
- Links to pages a role cannot open still show on dashboards; they land on "No access".
- Members and the organization name are managed at `/settings`; creating an organization is still `scripts/org.ts`. Role changes are not audit-logged, and there are no email invitations.

## Before offering REAM to other AppFolio users
- **Chart of accounts is hardcoded to one account's numbering** (4100 rent, 6121/6122/6124 debt, 1150-1170 cash, expense-group ranges, "due to forte", "Forte card"). Another customer's numbers would be wrong, silently. Make the mapping per organization.
- AppFolio credentials come from one `.env.prod`; store them per organization, encrypted (Supabase Vault), and schedule syncs per organization.
- Cost-type rules take a customer's regular expression and run it in the database: add a statement timeout or restrict the syntax.
- **The app logs in as the database owner, which can bypass row-level security**, and switches to `ream_app` per transaction. One SQL injection could switch back. Give the app its own login role with no bypass and no membership in the owner.
- The database trusts `app.org_id` from the app server. For a hosted service, derive the organization from the signed-in user's token.
- The app's own queries (`src/lib/metrics/`) join on AppFolio ids without `org_id`; they run only under row-level security.
- Benchmarks and default cap rates are Chicago's; some page notes quote one portfolio's history.
- Confirm AppFolio's terms allow a third-party service on the Reports API.
- Performance with many organizations in one database is untested.

## Performance
- App reads and rebuilds turn nested loops off to work around bad row estimates on the JSON-backed views; materializing those views would remove the need. The property manager dashboard is about 1s slower for it.

## Hub conventions not yet taken
- CI and quality gates (knip, jscpd), migration-order and squawk checks, gitleaks, fast-check property tests, config-as-code.
- CI, branch protection and PR-based shipping (`.claude/rules/ship-via-pr.md` describes the target; until then commits go straight to `main`).
- Repository name: `warray` for now; brainstorm and rename later.

## Shared setup
- Other repos do not have the worktree cleanup yet: only repos with `.claude/shared-rules.json` are synced. Each needs that manifest and a run of the sync script.
- Decide whether the shared rules repo becomes a general shared framework (rules, synced files, and a package for the code now copied from Hub). Deferred because it means a rename and a packaging choice.

## Testing
- CI does not block a bad change yet: `main` has no branch protection, so a failed gate only turns the run red. Needs a ruleset requiring `Test and coverage` and `Migrations and pgTAP`, then everyone ships through PRs (`project-checks.md`).
- Pages and server actions under `src/app` are almost untested; add tests and raise the floors in `config/coverage.json`.
- Coverage counts `src/` only: the importer and other scripts, and the SQL views behind the metrics, are not gated. The SQL needs more pgTAP tests.
- Hub also lints and gates duplicated and unused code; not taken yet.
