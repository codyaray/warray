# TODO

Things decided against or deferred, so they are not lost. See `.claude/rules/defer-to-todo.md`.

## Data
- A property in two property groups can still appear twice in snapshot reports other than receivables and delinquency (rent roll, units), when the two groups' rows differ. No property is in two groups today. `bronze.sync_runs.property_ids` now records what each call asked about, which a fix could use.
- The receivables aging charts were seen empty for one property group while the rent ledger showed unpaid rent there. The likely cause (only the newest import day of the organization was shown) is fixed by `20261210010000`; compare that group with AppFolio's aged receivables after applying it, then remove this.
- Showings: AppFolio marks nearly all of them Canceled. Find out whether the showing scheduler fails to report outcomes back; until then the funnel cannot say which happened.
- Leasing funnel: showings booked in the days just after a move-in (the listing was still up) count toward the next lease; needs a date the unit was listed again, which no report read so far gives.
- Leasing funnel: no listing date, so there are no days-on-market or showings-per-week figures. Keeping a dated history of the posted flags would give them.
- Building-level cash is pooled across buildings (bills are paid from one building's account for another); there is no bank-statement source.
- Loan balances, prepayment dates and a refinance rate are entered by hand on `/inputs`; until then debt screens use implied values.
- Lender escrow is the ledger total of the escrow account and ignores tax and insurance the lender paid but nobody booked; add an input for the lender-statement balance.
- Bills with no work order (`/jobs/no-work-order`): confirm with AppFolio whether work orders exist for the large electric, HVAC and unit-turn bills.

## Metrics
- Accounts mapped as "Other capital account" count as capital in cash movements but not in a building's cost, as before the mapping was added; confirm which of them are building cost and remap them.
- Decide whether the 2025 renovation spend counts as capital or operating for NOI and DSCR (Jobs can tag it capital; the P&L books it as AppFolio does).
- Economic occupancy counts garage and parking units as units; exclude them like the building unit counts do.
- Suggested jobs are grouped by month, so a job that spans two months shows twice; merge them.
- Contractual revenue (`/rent-roll`): rented add-ons with no price under-count the total; resolve each in AppFolio (price it or confirm it is free). Also not done: a history of contractual revenue by month (the rent roll is a snapshot), and lease-end dates or escalations for a forward view.
- Utility recovery (`/costs`): the rules in `app.utility_recovery_rules` have no screen, only a local statement (like `app.cost_type_rules` had before `/costs/rules`). Decide with the owner whether the utility reimbursement fee counts as recovery (it does not today), then add an edit page. Also not done: electricity, gas and garbage recovery, and a per-tenant view of who was billed.
- Parking: compare listed rent of rented items with the parking income account each month.

- Returns: depreciation is straight-line on the purchase price (no later capital additions, cost segregation or bonus depreciation) unless the annual figure is entered; after-sale returns (selling costs, recapture, IRR) are not computed.
- Returns: equity is today's even when Cash flow shows a past period; keeping a history of values and balances would allow return on average equity and measured appreciation.
- One loan shows interest but no principal in the last 12 months; confirm whether it is interest-only or booked wholly as interest.
- Renewals: old rent is read from the rent-income accounts of the tenant ledger by unit address and the tenant's series (no occupancy id in that report). Compare a few renewals and re-lets with AppFolio's rent roll and lease history, and remove this once confirmed. Renewals where the ledger has no charge the month before, or a tenant who moved in that month, show no old rent.
- Renewals: a renewal signed for a future date shows no new rent or uplift (the rent roll still holds the old rent). The new rent would come from the lease itself, which no report read so far gives.
- Renewals: the renewal rate (renewed ÷ leases that came due) needs tenants who left instead of renewing at lease end; add it once move-outs are tied to lease ends. `renewalRate` benchmark is shown on the tile for reference only.

## UI
- Renewal plan (deferred by the owner): per lease, a status (not started, offer planned, sent, signed, declined), a planned send date and a note, so the tab can say how many renewal offers still have to go out and when ("send after the holidays" means a January date). Needs an org-scoped `app.renewal_plans` table created empty (RLS and a tenancy test like the other `app.*` tables), a server action to edit it from the Moves & expirations tab, and a column and filter on the upcoming-expirations table. AppFolio does not report offers sent, so the plan would be the only record.
- Asset Manager overview: a tile with the annual value added by recent renewals, linking to the Moves & expirations tab, with the `renewalIncrease` benchmark note. Skipped for now; the figure is `renewalTotals` in `src/lib/renewals.ts`, fed by `gold.lease_renewals`.
- Line and area charts do not drill down (bars do, as do the P&L and NOI lines that already linked). Each needs a detail source in `src/lib/metrics/drill.ts`.
- Clicking one segment of a stacked bar opens the whole bar; passing the series would let the detail page filter or sort by it.
- The Portfolio schedule links to `/portfolio/sreo.csv`, which has no route; build it or remove the link.
- Apply the global period picker to the dashboards, ledger and Jobs; only the cash, P&L and cash-flow pages use it now.
- Monthly charts on P&L, Cash flow and Cash always show the last 24 months, whatever period is picked; an older range changes the totals and tables only. Needs the trend queries to take the period.
- Extend the trace guide to rent collected / scheduled, DSCR and occupancy tiles.
- Account mapping: the "Accounts not mapped" banner only counts the expense accounts with no group; it should name them and link to their rows, and unmapped rows should be marked. Deferred to keep the save-as-you-go change small; needs the banner to read the account list, not just a count.
- Links look like plain text across the app ("Map accounts", the view filters). Needs an underline or other cue in the shared link style, checked against the Hub-copied files.

## Owner view
- Owners cannot sign in to it: only admins and asset managers see `/owner`. An owner login needs an `owner` role, per-building grants (see Access) and hosting, and a decision on whether owners see residents' names.
- Bank balances are the ledger's. Real balances, and partnership accounts AppFolio does not hold, need a bank feed or a hand-entered balance with its date; until then write a Bank balances note.
- It is always "today": nothing is frozen per month, and there is no email or PDF to send and no "what changed since the last update". Needs a stored snapshot per month.
- Notes have no due date, so insurance renewals, inspections and court dates do not remind anyone.
- No drafted commentary: a summary of what changed could be generated for the writer to edit.

## Scheduled imports
- The Import data page (`/data/import`) starts `scripts/nightly-import.ts` as a detached process of the app, so it only works where the app runs on the machine with the database and Node (today, this Mac). A hosted app needs a job queue or worker instead. It shows live status from `bronze.sync_runs` and the import lock, but not the importer's output, and it cannot cancel a run. Only admins may use it (`data.import`); give it to other roles if wanted.
- Hosted scheduling: the nightly import runs on the owner's Mac. Once hosting is approved, run `node scripts/nightly-import.ts --allow-remote` from a scheduler with `DATABASE_URL` set to a direct connection as the database owner (a transaction-mode pooler would drop the import lock), add an alert that does not depend on a Mac notification, and keep its log somewhere durable.
- A Mac asleep at the scheduled time runs the import when it wakes (several missed nights make one run). Powered off or logged out, nothing runs until the next scheduled time; only the in-app warning shows it. Waking the Mac for it would need `pmset repeat`, which needs an administrator.
- Docker and Supabase are not started by the nightly job; if they are down it fails and notifies.
- If `.env.local` or the Node binary is gone, the job dies before it can notify; see `schedule-import.ts status` and `.local-data/nightly-import.stderr.log`.
- `appfolio-discover.ts` does not take the import lock, so a probe during an import can still draw a 429 for both.
- A group that was imported by hand but is not in `app.property_groups` is not refreshed nightly.
- Old receivables and delinquency snapshots accumulate, one per day per group; add a retention rule when size matters.

## Access
- **Hosting is not set up**, so sign-in works against the local stack only (`db-core` refuses any other database). Deploying needs a hosted Supabase project with the `config.toml` auth settings and `supabase/templates/sign_in.html` applied (email confirmation on), an SMTP sender, the env vars declared in `config/env-vars.ts`, and security headers.
- Sign-in rate limits are Supabase's, counted per IP address, and every request comes from the app server: one person can use up everyone's allowance. Before hosting, forward the visitor's address or add a captcha.
- Anyone with the public key can register a password for any address. The app ignores password sessions (`src/lib/auth/identity.ts`); turn password sign-up off if the hosted project allows it.
- No second factor; offer one for admins before other customers.
- After signing in you land on your dashboard, not the page you first asked for.
- Property-level grants: a member sees every property in their organization. Forte staff were to be limited to one property group.
- Column-level limits: "no contact PII" for asset managers and accountants is not enforced (no page shows contact details today).
- Role matrix (`src/lib/auth/permissions.ts`) is the draft from the architecture doc: confirm that property managers see no financials and leasing agents see no residents.
- Links to pages a role cannot open still show on dashboards; they land on "No access".
- Members and the organization name are managed at `/settings`; creating an organization is still `scripts/org.ts`. Role changes and sign-ins are not audit-logged, and there are no email invitations.

## Before offering REAM to other AppFolio users
- Some accounts are still recognised by name, so another customer's differently named ones are missed silently: "Property Tax" and "Property Insurance" (the P&L's big three, stabilised NOI), prepaid rent, security deposit and capital accounts in cash movements, and the utility flag in Insights. Needs roles for tax and insurance on `/settings/accounts`.
- An organization with no account for a role (no parking, no management card) is warned about it for good; add a "we have none" choice to the mapping.
- Account mapping changes are not audit-logged.
- Property groups are added to `app.property_groups` by hand; the nightly import skips an organization that has none. Needs a screen.
- AppFolio credentials can be saved or replaced at `/settings/appfolio`, not removed or tested there, and changes are not audit-logged. Supabase also lets `service_role` read Vault: before hosting, keep that key out of the app.
- Cost-type rules take a customer's regular expression and run it in the database: add a statement timeout or restrict the syntax.
- Someone who takes over the app server holds both database logins and can reach every organization. `app.org_id` is still chosen by the app: for a hosted service, derive it from the signed-in user's token.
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
- Switch Hub to `@codyaray/ui` for `Tooltip`, `Kbd` and the keyboard helpers; until then there are two copies and `pnpm hub:drift` no longer compares them. Needs a Hub PR.
- Move the rest of the UI code REAM copies from Hub into that package, after Hub has switched. The shortcut registry, sidebar save, `plum` token and `track` need ways for each app to plug in its own (`docs/HUB_SHARING.md`).
- The tooltips and keyboard-shortcuts rules name guard tests REAM does not have (native `title`, hand-rolled tooltips, shortcut drivers); add them or trim the rules.
- Hub also still has its own copies of the dev-kit scripts.

## Testing
- Auto-merge needs the `GH_TOKEN_AUTO_MERGE` secret on GitHub: put it in `.env.shared` and run `node scripts/env-sync.ts github`.
- Pages and server actions under `src/app` are almost untested; add tests and raise the floors in `config/coverage.json`.
- Coverage counts `src/` only: the importer and other scripts, and the SQL views behind the metrics, are not gated. The SQL needs more pgTAP tests.
- Hub also lints and gates duplicated and unused code; not taken yet.
