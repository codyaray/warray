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
- Custom date range in the period picker (it offers ranges, years and single months). Needs a new period id in `parsePeriod` and two date inputs in the popover.
- The header scope picker does nothing while the address has `?e=` (a drill-down). Remove the parameter on pick, as `PeriodPicker` does for `?period=`.
- Extend the trace guide to rent collected / scheduled, DSCR and occupancy tiles.

## Access
- Sign-in and roles are not built; everyone sees everything, including tenant details.

## Hub conventions not yet taken
- CI and quality gates (knip, jscpd), migration-order and squawk checks, gitleaks, fast-check property tests, config-as-code.
- CI, branch protection and PR-based shipping (`.claude/rules/ship-via-pr.md` describes the target; until then commits go straight to `main`).
- Repository name: `warray` for now; brainstorm and rename later.
