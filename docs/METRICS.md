# Metric definitions

> **Status:** living. Definitions for the exploratory dashboards. Change a definition here and in the SQL view or query it names, together.

All figures come from AppFolio's Reports API for the Warray property group, stored locally. The ledger is **cash basis**.

## Account mapping

Which account is which is set per organization (`app.account_mapping`, edited at `/settings/accounts`), never by account number in code. Names below such as "rent income" or "operating cash" mean the accounts mapped to that role; several accounts can share one.

| Role | Used for |
|---|---|
| Rent income | Rent ledger, rent collected, the P&L rent line |
| Parking income | Parking income on `/parking` |
| Operating cash | Cash balances, cash movements, "paid from operating cash" |
| Security-deposit cash, security deposits held | Deposit cash against the liability |
| Reserve cash | Reserve balances |
| Mortgage interest, principal | Debt service, DSCR, cash flow |
| Lender escrow | Escrow balance and history, "paid from escrow", cash movements |
| Capital asset | Building cost in the ledger; capital in cash movements |
| Other capital account | Capital in cash movements only |
| Mortgage loan | Loan proceeds shown on Inputs |
| Management company card payable | "Paid by management card", repaying the card in cash movements |

- **Class** of an account (`silver.accounts.account_class`): a rent, interest, principal or escrow role decides it; otherwise the AppFolio type does.
- **Expense group**: mapped per expense account; with none it counts as Other operating.
- **Missing mapping**: pages that depend on a role with no account in the chart, or on groups while an expense account has none, say so (`src/components/MissingAccounts.tsx`).
- Saving the mapping rebuilds that organization's derived tables.

## Definitions

| Metric | Definition | Where |
|---|---|---|
| Physical occupancy | Units with an active tenancy at month-end ÷ units that existed (`created_on` ≤ month-end). Tenancy from `tenant_directory` move-in/move-out. | `gold.occupancy_monthly` |
| Gross potential rent (GPR) | Sum of market rent of every unit that existed that month, vacant or not. **Uses today's market rent for all history** (AppFolio gives no market-rent history). | `src/lib/metrics/asset.ts` |
| Gross scheduled rent | Rent charged to tenants (rent income accounts) in the month, from the per-tenant ledger. A ledger row belongs to the property of the unit at its address (the report has no ids and can leave the building name blank). | `gold.rent_ledger`, `gold.rent_collection_monthly` |
| Rent collected | Payments applied to rent (rent income accounts) in the month. Equals GL rent receipts (checked on the Rent ledger page). | same |
| **Asset manager:** collected ÷ GPR | Rent collected ÷ gross potential rent. | Asset manager page |
| **Property manager:** collected ÷ scheduled | Rent collected in the month ÷ gross scheduled rent. "To date" version: scheduled rent eventually paid, oldest balance first. | Property manager page |
| Payment allocation | First in, first out per tenant ledger: a payment clears the oldest unpaid balance, then the current charge; any excess is prepaid. Computed from monthly totals, so it can differ from AppFolio's allocation of a single payment to a single charge. | `gold.rent_ledger` |
| Current arrears | Unpaid rent (ending balance > 0) on ledgers with a charge or payment that month. | `gold.rent_collection_monthly.arrears_current` |
| Former-tenant balances | Unpaid rent on ledgers with no charge or payment that month (past tenants). AppFolio's aging report omits these. | `balance_former_tenants` |
| Tenant receivables and aging | AppFolio's aged receivables detail, taken once a day per property group. Each group shows its own newest successful snapshot, so groups can be as of different days. A property in several groups is read from the newest of them only. | `silver.receivables` |
| NOI | Revenue (Income and Other Income accounts) − operating expenses (AppFolio "Expense" accounts), cash basis. Debt, escrow, distributions and contributions are excluded. | `gold.pnl_monthly` |
| DSCR | Trailing-12-month NOI ÷ trailing-12-month mortgage interest + principal (mapped roles). Also a last-3-month run-rate. | `src/lib/metrics/asset.ts` |
| Rent in place | Current rent of occupied units (`silver.units.rent`); a vacant unit counts $0 whatever the rent roll holds. Garage and parking spaces held as units are units too. | `src/lib/metrics/rent-roll.ts`, `/rent-roll` |
| Rented add-ons | Monthly amount of rentable items (parking, garage, storage) that are rented. A rented item with no amount or $0 adds nothing and is listed on the page to check in AppFolio. | same |
| Contractual recurring revenue | Rent in place + rented add-ons, per month. Its market equivalent is market rent of every unit, vacant or not, + the same add-ons. Under-counts while rented add-ons are unpriced. AppFolio's rent roll omits add-ons. | same, `/parking` |
| Loss to lease | (Market rent − current rent) ÷ market rent on occupied units, today. | asset page |

## Utility recovery

`gold.utility_recovery_monthly` (one row per building and month), shown on `/costs` for the chosen scope and period (the last 12 months by default, or any range from the period picker).

- **Cost**: debit minus credit on the expense accounts the organization's `cost` rules match.
- **Recovered**: credit minus debit on the other-income accounts its `recovery` rules match, the water and sewer billed back to tenants.
- **Recovery %**: recovered ÷ cost, for a month, a building or the whole range; no percentage when the cost is zero. Bills land every other month or so, so one month swings; read the range total.
- **Rules**: `app.utility_recovery_rules` (kind `cost` or `recovery`, matched on account number or name, case-insensitive regular expression). Starting rules for a new organization are generic wording: expense accounts named Water or Sewer, income accounts named like "Utilities - water". Reimbursement fees and other income are not counted until a recovery rule matches them. Change the rules with a local statement; there is no screen yet (`docs/TODO.md`).
- **Not counted**: electricity, gas and garbage (not back-billed through these accounts), and recoveries booked to an account no rule matches. A building whose tenants pay the utility directly shows cost with no recovery.

## Leasing funnel

`gold.leasing_funnel`, one row per unit to fill: vacant, on notice or being evicted by the rent roll, or with an application still open.

- **Window**: activity after the last tenancy's move-in (all of it if the unit has never been let).
- **Listed**: AppFolio's `posted_to_website` and `posted_to_internet` flags on the unit.
- **Leads**: guest cards for the unit, each card once (AppFolio repeats some).
- **Showings**: those booked after that move-in and whose time has passed, whatever their status; "next" is the earliest one ahead that is not canceled.
- **Applications**: **open** is any status but Canceled, Denied or Converted; **screened** has a screening date; **approved** is Converted or Approved.
- **Applications per lead** counts leads from the date of the first application on file.

## Renewals

Shown on the Leasing agent, Moves & expirations tab. A renewal does not create a new occupancy: the same `occupancy_id` carries on with a new `last_lease_renewal` and `last_rent_increase` (tenant directory).

- **Leases coming due** (`silver.lease_expirations`): AppFolio's lease expiration report, one row per occupancy. **Eligible** is AppFolio's own renewal eligibility. Month-to-month leases have no end date. Whether an offer has been sent is not in any report.
- **Renewed** (`gold.lease_renewals`): occupancies with a `last_lease_renewal`, listed for the last 90 days. A renewal dated in the future is **signed, starts later**: it shows today's rent as the old rent and has no new rent, uplift or value.
- **Old rent**: the tenant's own rent charge in the month before the rent increase. It comes from the tenant ledger (`resident_financial_activity`, accounts mapped to the rent income role), which has one row per tenant and account for every month since 2021 (`silver.unit_rent_monthly`). The ledger has no occupancy id, so a ledger row is matched to its unit by unit address, and the tenant is the series charging the most in the increase month. It is left blank (not guessed) when the ledger has no charge that month, or when the tenant moved in during it (a part-month charge).
- **New rent**: the current rent on the rent roll (`silver.occupancies.rent`).
- **Uplift** = new rent − old rent; **uplift %** = uplift ÷ old rent; **annual value added** = uplift × 12. The average uplift is total uplift ÷ total old rent over renewals with a known old rent.
- **Re-let uplift** (`gold.relet_uplift`) is a separate figure: a tenancy that started after another in the same unit ended, not renewed since move-in, against the previous tenancy's largest rent charge in its last three months. It is not added to the renewal figure.

## Jobs

- **Job total**: paid plus unpaid of the bill lines linked to the job. A unit turn's lines are those whose work order belongs to the turn.
- **AppFolio's total billed** (unit turns): `total_billed` from the unit-turn report, shown as is. It can differ from the job total.
- **Work orders with no bill**: the turn's work orders, not canceled, with an amount and no bill line. The job page compares their sum with the difference between the two figures above. That they make up the difference is observed, not documented by AppFolio.

## Known distortions

- **Renovation spend in operating expense.** A renovation period booked unit turns, supplies, flooring and painting as operating expense, which depresses trailing-12-month NOI. Not reclassified.
- **Property tax** can lag: check the last month it was posted before reading recent NOI.
- **Showing statuses** come from AppFolio as they are, and nearly all read Canceled, so showing counts are of showings booked, not of showings that happened.
- **Debt balances and payments** are empty in AppFolio's loan records, so only rate and maturity are shown.
- **Occupancy before a lease-up** counts newly added units from the date they were created in AppFolio.

## P&L views and job tags

- **View switch** (`/pnl?view=cost`): operating expense grouped by AppFolio category (`gold.pnl_monthly.expense_group`) or by cost type (`gold.cost_lines.cost_type`, rules at `/costs/rules`). Both group the same lines, so totals, NOI and cash flow match. Debt and distribution lines stay as AppFolio classes in both.
- **Job tag** (`gold.cost_lines_tagged`): a payment line takes the job of the bill it paid, paired on building, account number, payment date, amount and check reference (`gold.cost_line_jobs`). Journal entries and card allocations have no bill and show as "No job". A suggested cluster counts only if named or at least `job_suggest_min_total`. A work order with no type given counts as repair.

## Benchmarks

Listed with source and confidence in `src/lib/benchmarks.ts`. Metrics with no credible public source (economic occupancy, delinquency, loss to lease, Chicago management fee) say so instead of showing a number.

## Owner view

`/owner`, the partnership update (`src/lib/metrics/owner.ts`, `src/lib/owner.ts`). It follows the scope filter.

- **Operating cash by owner entity**: ledger balance of the operating-cash accounts, netted across the entity's buildings in view. Not the bank's balance, and an account outside the imported property groups is not in it.
- **After bills** = operating cash − unpaid bills. **Cover** = after bills ÷ average monthly operating expense and debt service (last 12 closed months, so one-off repairs raise it). Graded as on `/cash`: under 1.5 months is Low, under 3 is Watch.
- **Delinquency**: AppFolio's delinquency report as of the newest import of each property group (`silver.delinquency`), balances above zero. A property in several groups is read from the newest of them only, as for receivables. Only the latest three tags are shown.
- **Leasing**: the leasing funnel above.
- **Maintenance**: work orders opened and completed in the last 30 days, those still open, and the ten largest bills dated in that window (any account, distributions included).
- **Notes** (`app.owner_notes`): about a property group, building or unit. Open until marked done, then shown struck through for 30 days. A unit's open notes also appear on its delinquency or leasing row.

## Navigation and scope

- **Tabs** follow Hedgie Hub's "tabs are paths" pattern (`src/components/Tabs.tsx`, `src/lib/tab-routes.ts`): the first tab is the base path (`/dashboard/property-manager`), the others are `/dashboard/property-manager/rent` and so on, and a click switches instantly and rewrites the path. Differences from Hub: one optional catch-all route per dashboard instead of a folder per tab (there are no sibling `[id]` routes to clash with), and a tab switch keeps the query string (the rent ledger's unit picker uses it).
- **Scope filter** (`src/lib/scope.ts`, `src/components/ScopePicker.tsx`): the search box in the top bar narrows every dashboard to all properties, one portfolio (an owner entity inside the Warray group) or one property. It is a cookie, not a URL parameter, so it carries across dashboards and tab paths stay clean. Every query takes the property ids as `$1`; views carry `property_id`. AppFolio's budget comparison is portfolio-level only, so the Budget tab is blank while a scope is set.
- **EntitySearch** (`src/components/EntitySearch.tsx`) is a lean replica of Hub's, with the same props, so it can move into a shared package later.

## Drill-down, insights and portfolio pages

- **Drill-down.** Tiles, card headers, table rows and chart points link one level deeper (`href` on `Tile` and `Card`, `rowHref` on `DataTable`, `drill` on `Chart`). `/pnl` goes: all properties → portfolio or property (`?e=g:ID` or `?e=p:ID`) → expense category (`&g=...`) → accounts, month trend and the largest bills. At each level "why" compares the entity's spend per unit per year with every other Warray property; gap = (this − others per unit) × this entity's units. A month can be chosen with `period=m:YYYY-MM`.
- **Cash flow** = NOI − mortgage interest − principal = *cash flow after debt service*; minus owner distributions = *cash flow after distributions* (the headline). Contributions are shown beside it, not netted in.
- **Cash and reserves** (`/cash`): operating cash, reserve cash and lender escrow by month and by building. Cover = operating cash ÷ average monthly operating expense and debt service over the last 12 months. Operating cash by building is pooled in practice, so a building can be negative while the total is healthy.
- **Watch list** (`src/lib/metrics/anomalies.ts`): expense category well above a building's usual month; building collecting under 92% of scheduled rent; two or more occupied units lost in a month; a building whose T12 expense ratio is 15 points above the rest.
- **Insights** (`src/lib/metrics/insights.ts`): account-level expense increases (last 3 months ≥ 1.5× the prior 12 and ≥ $250 a month more; utilities noted as possible leak or meter issue); units with 4+ resident requests in 12 months; building systems with repeat requests (6+ over 4+ months, 2 years); repair accounts billed 3+ times and $3,000+ in 24 months at one building.
- **Portfolio** (`/portfolio`): schedule of real estate owned (also as CSV), value and returns, debt and refinancing, and an AHSAP screen. Everything is an estimate built from the ledger plus hand-entered inputs (`/inputs`, table `app.property_inputs`, defaults in `app.settings`).
  - *Stabilised NOI* = last three closed months × 4, less property tax not yet posted (last year's tax minus the tax in those months × 4).
  - *Value* = stabilised NOI ÷ cap rate, at the low and high of the range (default 6.0–6.8%, Chicago-area), or the appraisal if entered.
  - *Debt is held by the owner entity*, so DSCR, LTV and returns are per entity. Where no loan balance is entered, balance = interest paid over 12 months ÷ the loan rate, labelled "implied".
  - *Refinance screen*: max loan = lower of target LTV × value and the loan at target DSCR on a 30-year amortisation at today's rate; needs the prepayment end date and a refinance rate from the Inputs page.
  - *AHSAP* (Cook County Assessor): 7+ unit multifamily, new construction or substantial rehab (the Assessor has said on or after 1 Jan 2015), rent and income limits from HUD AMI, applications before 5 September. The screen checks size and recent rehab spend only; the rent and income test needs IHDA limits.

## Returns on equity

All in `src/lib/returns.ts`; shown on Portfolio › Value & returns, Cash flow and Asset manager. A year of return from the last 12 closed months; Cash flow scales a shorter period to a year.

| Term | Definition |
|---|---|
| Equity today | Estimated value (mid) − loan balance (entered, else implied). |
| Cash invested | Per building: the Inputs value, else owner contributions in the ledger. The ledger starts when AppFolio did, so enter it if money went in before that. |
| Cash | NOI − mortgage interest − principal. |
| + Loan paydown | Adds principal posted to the ledger. |
| + Appreciation | Adds value × `appreciation_rate`. An assumption, not a measurement. |
| + Depreciation tax savings | Adds annual depreciation × `tax_rate`. Depreciation = the Inputs value, else purchase price × (1 − `land_share`) ÷ 27.5 years. Assumes the owners can use the deduction; ignores recapture on sale. |
| Cash-on-cash | Cash ÷ cash invested. |
| Cash yield on equity | Cash ÷ equity today. |
| Distribution yield | Owner distributions ÷ cash invested. |
| Equity multiple | (Distributions to date + equity today) ÷ cash invested. |
| Run-rate | Same, with stabilised NOI in place of the last 12 months' NOI. |

- **Missing inputs** leave that step and every later one blank.
- **Shared loans:** a selection with only some of an entity's buildings gets the balance in proportion to interest paid. If payments are not booked on every building, equity and returns are blank.

## Landing on a number (the trace guide)

A tile or link can point at the exact row a number lives on and walk through how it is built.
- **Anchor:** the destination row or card has an id (`DataTable rowId`, `Card id`), and the link ends in `#that-id`. The target is scrolled into view and flashed (`:target` in `globals.css`).
- **Guide:** adding `?trace=<key>` to the link opens a small panel (`src/components/TraceGuide.tsx`) that confirms the number clicked, shows its value read from the page, and offers "How is this built?" to step through the pieces, highlighting each. Traces are defined in `src/lib/traces.ts`: the result's element id and the ordered pieces. Values come from the page, so they always match what is on screen.
- **Adding one:** give the destination elements ids, add a trace to `TRACES`, and link the tile to `path?trace=key#result-id`.
- **Covered so far:** the P&L lines (revenue, operating expenses, expense ratio, NOI, debt service, cash flow after debt service, distributions, cash flow after distributions), cash on hand, and every tile that points at them (Cash flow, P&L, Cash, Asset manager, Admin overview). Other tiles open the right page and section; they do not yet land on a single row or run a guide.
