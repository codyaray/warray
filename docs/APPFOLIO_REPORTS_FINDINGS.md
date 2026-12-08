# AppFolio Reports API: discovery findings

> **Status:** snapshot, 2026-12-04, from live read-only calls made with `scripts/appfolio-discover.ts`. Shapes and counts only: no row values, names or ids of people are recorded here. Re-run the script to refresh.

## Access

- Host `https://<subdomain>.appfolio.com/api/v2/reports/<report>.json`, `POST`, Basic auth, JSON body. Confirmed.
- A property group is selected by id (`--group <id>`; ids and names live in the local database, `app.property_groups`, not in the repo). The filter `properties.property_groups_ids: [<id>]` works on every report tried except the account-wide ones noted below. Several groups can be imported side by side; each run is tagged with its group (`bronze.sync_runs.params`).
- Responses are `{results: [...], next_page_url}`. A page holds up to 5,000 rows (confirmed on a large ledger pull).
- **No rate-limit headers** were returned. The script throttles to one call per 2.3 s (the 7 per 15 s limit is unverified). Latency 1.2 to 6 s per call.
- `property_group_directory` returns one row per (property, group). Group ids can be `null` for some rows, so always select by id and not by name.

## Reports that work

| Report | Grain and useful keys |
|---|---|
| `property_directory` | one per property; `property_id`, `portfolio_id`, fees, late-fee policy, `owners`, `owner_i_ds`, `units`, `sqft`, `year_built` |
| `unit_directory` | one per unit; `unit_id`, `property_id`, market and advertised rent, bedrooms, bathrooms, `sqft`, `rent_ready`, `visibility` |
| `rent_roll` | one per unit, **as of now**; `unit_id`, `occupancy_id`, `tenant_id`, `rent`, `market_rent`, `lease_from/to`, `move_in/out`, `past_due`, `last_rent_increase`, `next_rent_increase`, `status` |
| `tenant_directory` | one per tenant per occupancy; `occupancy_id`, `lease_from/to`, `move_in/out`, `rent`, `deposit`, `status`, `last_lease_renewal` |
| `general_ledger` | **row-level**: `txn_id`, `txn_detail_id`, `account_id`, `property_id`, `unit_id`, `occupancy_id`, `party_id`, `debit`, `credit`, `post_date`, `type`, `txn_created_at`, `txn_updated_at`, `reference`, `remarks` |
| `chart_of_accounts` | **account-wide, not filterable** (Forte's chart); `gl_account_id`, `account_type`, `number`, `sub_account_of_id`, `fund_account` |
| `trial_balance` | by account name only (**no account id**), `balance_forward`, `debit`, `credit`, `ending_balance` |
| `income_statement` | by account name, month-to-date, year-to-date, last year to date |
| `annual_budget_comparative` | by account name, budget and actual, month and year to date. **Budgets exist in AppFolio** |
| `aged_receivables_detail` | per charge with aging buckets, `occupancy_id`, `txn_id` |
| `delinquency` | per occupancy; buckets, `in_collections`, `last_payment`, `payment_plan` |
| `work_order` | `work_order_id`, `status`, `priority`, `created_at`, scheduled start and end, `vendor_id`, `unit_turn_id`, `amount` |
| `bill_detail` | per bill line; `txn_id`, `vendor_id`, `work_order_id`, `paid`, `unpaid`, `bill_date`, `posting_date` |
| `unit_turn_detail` | `unit_turn_id`, move-out and turn-end dates, days to complete, billed total |
| `lease_expiration_detail` | not yet inspected in detail |
| `rental_applications`, `guest_cards` | leasing funnel (leads and applications) |
| `showings` | one per showing; `showing_id`, `unit_id`, `guest_card_id`, `showing_time` (UTC), `status`. **Empty without `showing_date_from` / `showing_date_to`**. `guest_cards` and `rental_applications` likewise return about a month unless given `received_on_from` / `received_on_to` |
| `loans` | `interest_rate`, `maturity_date`, lender name; **`ending_balance`, `monthly_payment` are empty** |
| `owner_directory` | owners of the group |
| `vendor_directory` | **account-wide, not filterable** |

## What this changes in the design

1. **Row-level data exists**, so Silver can be built from GL, tenant, unit, bill and work-order rows, not just statements. Statements (trial balance, income statement, budget) are keyed by account **name**, so use them for reconciliation checks against our own GL rollups, not as inputs.
2. **Incremental sync works for the GL.** `general_ledger` accepts `updated_at_from`, so a sync can ask only for what changed.
3. **History depth:** several years of ledger history are available; the backfill is a one-time run, month by month.
4. **Point-in-time occupancy cannot come from `rent_roll`** (it is a present-day snapshot). Use `tenant_directory` with `tenant_statuses=all` (move-in, move-out, lease dates) to rebuild occupancy history, and **snapshot `rent_roll` daily** from now on for rents and status.
5. **Debt is partly available:** lender, rate and maturity date from `loans`, but not balances or payments. DSCR needs balances, so those still come from another source.
6. **Budgets are available**, but by account name and month/year. Actual-vs-budget can be built.
7. **Money is a two-decimal string and debit/credit are separate nullable columns.** Parse as decimal, never float.
8. **Account-wide reports (chart of accounts, vendor directory) include Forte data that is not ours.** Ingest only the accounts referenced by Warray GL rows and only the vendors referenced by Warray bills and work orders.
9. Some reports have fields that are always empty for this group (for example `legal_rent`, `unit_type`, `rent_status`). Bronze stores the whole row anyway; Silver ignores them.

## Sensitive columns seen (to decide: drop before storing, or restrict)

`tenant_directory`: `tenant_birthdate`, `tenant_notes`, `license_plates`, `insurance_policy_number`, `emails`, `phone_numbers`, `tenant_portal_login`, home address. `delinquency`, `work_order`: tenant email and phone. `property_directory`: owner phone numbers. `vendor_directory`: taxpayer data is likely present (not inspected). Free-text notes on any report can contain anything.

## Still to probe

Earliest `tenant_directory` history; `updated_at` filters on directories; `lease_expiration_detail` columns; `vendor_directory` columns; owner and ownership-percentage data (needed for ownership entities); `income_statement` for earlier periods; property group membership over time; `property_visibility: hidden` rows; balance sheet and cash flow; `check_register`, `deposit_register`.
