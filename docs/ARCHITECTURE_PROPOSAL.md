# REAM architecture proposal

> **Status:** proposal, updated 2026-12-04 with decisions in section 10.  Nothing is implemented. Written 2026-12-04 from a read-only review of Hedgie Hub (`~/git/quillandcup/hub`, `main`, 24 commits behind origin) and `~/git/codyaray/owner`. Hedgie Hub was not modified.

## 1. Headline

Hedgie Hub already is the "second app" foundation. It runs Bronze, Local, Silver and a Gold layer **inside Postgres on Supabase**, reprocessable from Bronze plus Local, with pull imports, nightly reconcile crons, repositories, permissions, an audit log and a heavy CI setup. REAM should copy that shape. The main disagreements with the brief and with Hub are in section 5.

## 2. Findings that change the plan

1. **Data never lives in the repo.** (Corrected after review: an earlier draft tied repo visibility to PII, which was the wrong framing.) Tenant PII and financials exist only inside the secured database. The repo holds code, migrations and docs. No real record appears in fixtures, tests, seeds, screenshots, logs or docs, only synthetic data. Credentials live in gitignored `.env.prod`, Vercel and Supabase secrets, never in git. Hub already enforces this style (it is a public repo, `public-repo-hygiene.md`, gitleaks, config in env vars). REAM copies those rules and adds a CI check that fails on anything resembling real tenant data. Repo visibility is then an ordinary choice about code, not a security control.
2. **Hub's "Gold" is not materialized.** `MEDALLION_ARCHITECTURE.md` says it was planned, never wired, and the tables are dead weight. REAM can't copy a working Gold layer. It has to be built, and it is the part where REAM departs from Hub.
3. **Hub's Silver rebuild fits event data, not a ledger.** Hub does DELETE+INSERT over date ranges and mints new UUIDs. For REAM this would break drill-down links and auditability. The fix is stable ids from source keys, as Hub already does for `prickles` (UPSERT on source key, DELETE orphans).
4. **Hub's limits matter at REAM's scale.** Hub's Supabase is Small compute (90 connections), has an 8s statement timeout on the app role, and PostgREST returns at most 1000 rows. GL history for a Chicago portfolio can run to millions of rows. Silver rebuilds and Gold must run as SQL in the database, not row-by-row through supabase-js.
5. **ADR 0001 (orgs, scopes, grants) already describes REAM's multi-entity needs**: pooled `org_id` plus RLS, grants as `(subject, role, scope, dates)`, relationship-derived access, external actors. It builds none of it, and it says retrofitting Hub's ~300 tables waits for a second consumer. REAM is that consumer, and it can implement the ADR from day one with no retrofit.
6. **`owner`** (Next 16, Drizzle, Supabase, Recharts, `sync_runs`, provider interfaces, "reported vs calculated" split) is relevant for patterns: dated snapshots, provenance columns, and calc as pure functions. It is a personal single-user app, so it is a reference only.
7. **AppFolio access is still the biggest unknown, now narrower.** You have a client id and secret for the **Reports API**. The PDF you attached (a print of appfolio.com/stack/partners/api, 2026-04-25) is the Stack **entity** catalogue, not the Reports API docs: it lists resources and attribute names only, with no auth, pagination, rate limits, report names, parameters or history limits. So it tells us what AppFolio models (section 6), not how we will fetch it. Third-party sources (unverified) say HTTP Basic auth and per-partner limits. I will not design Bronze around guesses: the Reports API docs (report list, parameters, paging, limits) are needed for step 1.

Sources: [AppFolio Stack partners](https://www.appfolio.com/stack/partners/api), [Jentic AppFolio listing](https://jentic.com/apis/appfolio.com/appfolio.md), [Endgrate reports tutorial](https://endgrate.com/blog/using-the-appfolio-api-to-get-report-(with-python-examples)). All third-party and unverified.

## 3. Proposed stack (Hub's, minus what REAM doesn't need)

| Concern | Choice |
|---|---|
| App | Next.js App Router, React, TypeScript, Tailwind, pnpm, Node 24 (same versions as Hub) |
| Hosting | Vercel free tier (codyaray team). Scheduled syncs can run from **GitHub Actions cron** (free on public repos) calling a script or protected route, so we do not depend on Vercel cron limits |
| Database | Supabase Postgres on the **Free plan to start**, **separate project**, one schema per layer: `bronze`, `silver`, `gold`, plus `app` for local data. Hub already uses a `bronze` schema |
| Migrations | Supabase CLI migrations, squawk, `new_id` prefixed ids, numbering checks (as Hub) |
| Data access | Repositories in `src/lib/data/`, generated types. See section 5 for the Gold exception |
| Charts and tables | Recharts (in both Hub and owner), plus a table component extracted from Hub |
| Jobs | Vercel cron to `/api/reconcile/*`, `/api/import/*`, `/api/process/*`, and `maxDuration` 300s. Heavy transforms are Postgres functions |
| Observability | Sentry, Vercel Analytics, `cron-heartbeats`, as Hub |
| CI | GitHub Actions as `ci.yml`: unit, db, pgTAP, migrations, deploy |
| AI/agents | Not in Phase 1. Gold metrics are exposed as a typed API so agents can call them later |

## 4. Capability classification

| Capability | Hub reference | Class | Notes |
|---|---|---|---|
| Repo layout, `@/` alias, docs layout with Status lines, AGENTS.md and `.claude/rules/` | `AGENTS.md`, `docs/README.md` | **Replicate** | Copy the conventions, and prune rules that are about members, Slack, etc. |
| Lint, knip, jscpd, vitest projects, husky, quality gate | `config/` | **Replicate** now, **extract** later | Config files, not a library. Copy first |
| Migrations tooling | `scripts/check-migration-order.ts`, `renumber-migrations.ts` | **Replicate** | Small scripts |
| Id scheme (`new_id`, prefixes) | `src/lib/ids.ts`, `SHORT_IDS_PLAN.md` | **Replicate** | REAM prefixes: `prop`, `unit`, `ten`, `lse`, `own`... |
| Pagination helper | `src/lib/supabase/paginate.ts` | **Extract** candidate | Generic. Concrete use in both apps |
| Repository pattern and in-memory twins | `src/lib/data/*`, `in-memory.ts` | **Replicate** | Domain-specific |
| Permissions registry, `can()`, `requirePermission` | `src/lib/permissions.ts`, `PERMISSIONS.md` | **Adapt** | Implement ADR 0001 with scope and `org_id` from day one. Candidate for a shared package once stable |
| Audit log | `ACTIVITY_AND_AUDIT_LOG.md` | **Adapt** | Read-only AppFolio means fewer audited writes, but role grants and metric overrides are audited |
| Bronze import routes, idempotency tests | `/api/import/*`, `tests/api/idempotency/` | **Adapt** | New AppFolio client, plus a `sync_runs` table (idea from owner) for cursors, status and errors |
| Nightly reconcile plus "nothing through webhooks alone" | `/api/reconcile/*` | **Reuse the rule** | Polling only, since AppFolio is pull-based |
| Silver processing and reprocessability tests | `/api/process/*`, `tests/api/reprocessability/` | **Adapt** | Stable ids from source keys, set-based SQL functions, scoped by period |
| Gold layer | none working | **Build new** | Section 5 |
| Config as code (`config/app.ts`, `env-vars.ts`) and "no hardcoded config" | `config/` | **Replicate** | Copy the files and rule, not the values |
| Secrets, env sync scripts | `ENV_MANAGEMENT.md`, `scripts/sync-to-vercel.ts` | **Replicate** | AppFolio credentials server-side only, never in the client |
| UI shell, tabs-as-paths, keyboard shortcuts, modal, data table pager, search | `src/components/`, `tabbed-pages.md` | **Replicate** now, **extract** later | Extract `@warray/ui` only after REAM has used the pieces |
| Notifier, Slack, email, chat, page builder, courses, billing, members | | **Not needed** | Skip entirely |
| Property, tenant, GL, metrics domain | | **Build new** | |

### Shared-package strategy

Both repos will be public with proprietary licenses, so extraction has no visibility problem, but each app keeps its own deployment, database and credentials. Recommendation: **do not extract in Phase 1.** Copy and note the origin. After REAM has reused a piece for a real cycle, create a small separate package repo (`@warray/*`, private registry or git dependency) and have both apps adopt it. The first candidates are the pagination helper, the id helpers, the permission core and the table components. Hub adopting it is a change to Hub, so it needs your approval.

## 5. Deviations from Hub, and why

1. **Medallion in Postgres, as you proposed. Agreed.** Several tens of thousands of units at most for Forte, far fewer for Warray. No warehouse is justified.
2. **Silver ids are derived from source keys** (stable), not minted on each rebuild. Reason: auditability and drill-down links. Silver tables UPSERT on source key and DELETE orphans, in one SQL function per entity, and run per entity and period.
3. **History in Bronze is append-only versions**, not UPSERT-only. Hub's Bronze overwrites. REAM needs "what did AppFolio say last month", so each Bronze row is keyed by (resource, source id, content hash) with `first_seen_at` and `last_seen_at`, or an equivalent. Bronze stores the raw JSON in `jsonb` unchanged, plus ingestion metadata.
4. **Gold is SQL, in the database.** Plain views for cheap metrics. Materialized views or incrementally built tables (`gold.monthly_property_financials`, `gold.unit_day_occupancy`) for heavy ones. A single `gold.metric_definitions` registry in code and docs names each metric once. Dashboards and agents call the same views. Gold is read through repositories or typed RPCs that apply the permission filter, never through ad hoc queries in pages.
5. **Multi-entity isolation from day one.** `org_id` on every row, RLS on every table, per ADR 0001. This is one deployment for Warray and potentially Forte, and it is the largest design risk, so benchmark RLS on the GL tables early.
6. **Point-in-time reporting** needs effective-dated Silver tables (`valid_from`, `valid_to`) for leases, rents, ownership percentages and unit status.
7. **Dependencies on missing data are first-class.** Each Gold metric records its inputs. A metric with an unavailable input (debt, budget, valuations, underwriting) returns "unavailable: needs X", never an estimate.

## 6. Metrics: what AppFolio can probably provide

This is **unverified until we see real API access.**

| Likely from AppFolio | Needs other sources (do not fabricate) |
|---|---|
| Occupancy, vacancy, lease expirations, renewals, rent roll, loss to lease | Debt balances, DSCR, refinancing exposure (lender data) |
| Charges, receipts, delinquency aging | Valuations and equity (appraisals, cap rates) |
| GL, income statement, NOI, expense ratios, per-unit opex | Acquisition underwriting vs actual (underwriting models) |
| Work orders, vendors, bills | Cash-on-cash and equity returns (capital contributions, distributions, partner ledger) |
| Budgets, if Forte keeps them in AppFolio | Benchmarks (external) |
| Capex, if coded to capital GL accounts | Renovation scope and ROI (project tracking) |

Ownership entities, property groups and partner splits are likely a **Local** layer of REAM-owned data, since AppFolio's owner model may not match Warray's partnership structure.

### What the attached PDF shows (entity catalogue, Stack API)

Entities listed: bank accounts, bills (with line items, GL account, property, unit, vendor, work order), charges, delinquent charges, recurring charges, tenant ledgers, GL accounts (with parent/sub-account, property ids, type), **general ledger details** (debit, credit, date, GL account, property, unit, line item and transaction ids, transaction type), journal entries, properties (with property group ids and type), property groups (type such as portfolio), owners and owner groups (current flag per property), units (leasing type, rent-ready), tenants (move-in/out, lease start/end/signed, primary tenant, status), leads, listings (advertised rent, available-on), rental applications, showings, vendors (insurance and contract expirations, 1099), work orders (status, priority, scheduled and completed dates, vendor), users, collections placements, and community-association entities. Many carry `LastUpdatedAt` or `LastUpdatedAtFrom` filters, which suggests incremental sync is possible **for the entity API**.

What it does **not** list, and that matters for our metrics: budgets, rent roll and loss-to-lease fields, bank balances for non-association accounts beyond the bank account record, debt, vendor payment history, and any historical rent snapshots. Some of these may exist as Reports API reports (rent roll, income statement, budget comparison, aged receivables are typical report names, **unverified**). Whether the Reports API returns row-level GL and tenant data or only aggregated report outputs decides how Silver is built, and I will not assume.

Also noted: the catalogue includes writes (create bill, charge, lead, etc.). REAM's read-only rule means the client wraps GET/report calls only, and no write method exists in the code.

## 7. Material tradeoffs and risks

- **Scope is the Warray property group inside Forte's account.** The credential can probably see Forte's whole portfolio, which is not ours. So the Warray group is the filter, applied **at ingest**: request by property group where a report supports it, and otherwise drop non-Warray rows **before** anything is written, including Bronze raw payloads. Forte's other properties' tenants and financials never enter our database. The group id is config, and the sync fails closed if the group can't be resolved. Group membership changes in AppFolio (a property added or removed) need a defined behaviour: new properties backfill, removed ones keep history but stop syncing. Confirm with Forte that this use of the credential is covered by whatever access they gave you.
- **API shape drives Bronze design.** If the only option is report endpoints, Bronze stores report outputs by report type and date, and Silver must be derived from reports, not from clean entities. That is harder and lossy. We will not know until step 1.
- **Supabase Free plan limits** (from Supabase docs via Context7): a project with too little database activity in a week is **paused automatically** (a few queries a day usually avoids it, and a nightly sync provides that, but it is not guaranteed); disk is fixed at 2 GB and the database goes read-only at 95%; there is a 500 MB database-size quota; Pro removes pausing. I did not confirm backup or connection limits from the docs I fetched, so check them. Consequences for design: (a) Bronze keeps versions, so it needs a **retention and compaction policy** from the start (store a payload only when its hash changes, and drop superseded versions of high-churn reports after N months); (b) Gold is incremental and compact, not a copy of Silver; (c) **no point-in-time recovery** is likely on Free, so we need our own encrypted logical backup, stored outside the repo (it contains PII), plus the ability to rebuild Silver and Gold from Bronze; (d) a paused or full database breaks syncs, so the sync job reports failure loudly (heartbeat and alert). Moving to Pro should be a no-code change, and the first trigger is size, recovery needs, or a pause incident.
- **PII lives only in the database.** Tenant PII (names, email, phone, applicant data, vendor taxpayer ids, owner contact details) needs column-level protection, as Hub does for Slack content (service-role-only tables, `security_invoker` views, column grants). Bronze keeps raw payloads, so the Bronze schema is service-role only and Silver/Gold expose PII columns only to roles with a specific permission. Vendor taxpayer ids and similar should not be ingested unless a metric needs them. **Exploration phase (decided):** we don't know the data's shape yet, so early development runs locally against real AppFolio data, **read-only**. Guardrails: the client has no write methods; credentials come from gitignored `.env.prod`; responses go only into the database (a local Supabase stack by preference) or into the gitignored `/.local-data/`, never anywhere else; nothing from a real response is copied into code, tests, docs, commit messages or PRs (shapes and counts only, not rows); the Warray property-group filter applies even locally. Once the shape is known we write a synthetic data generator, and from then on CI, tests and demos use synthetic data only.
- **Validation against AppFolio reports** (step 7) is the only real correctness check. Plan reconciliation tests per metric: GL totals, rent roll, delinquency.

## 8. Proposed first vertical slice

Properties, units, leases, occupancy, then GL transactions, in that order, to one dashboard (occupancy and NOI by property), with:

1. `sync_runs`, Bronze tables, and an AppFolio client with retry, backoff and cursor tracking.
2. Silver `properties`, `units`, `tenants`, `leases` and `gl_transactions`.
3. Gold `unit_day_occupancy` and `monthly_property_financials`.
4. One property-management page and one asset-management page, with drill-down to the underlying records.
5. A reconciliation test against one AppFolio report.

## 9. Roles and access (draft, for your correction)

Launch roles: **property manager, asset manager, accountant, leasing agent**. Forte staff may log in, so they are external actors under ADR 0001 (not admins), invited individually, with grants scoped to the Warray property group. Roles are bundles of permissions, and the check is one function (`can(actor, permission, scope)`), as in Hub.

| Capability | Property manager | Asset manager | Accountant | Leasing agent |
|---|---|---|---|---|
| Occupancy, vacancy, lease expirations, leasing activity | read | read | read | read |
| Maintenance and work orders, vendors | read | read | read (cost only) | none |
| Rent roll, delinquency, tenant contact PII | read | read (no contact PII) | read (no contact PII) | prospects and applicants only |
| GL, NOI, budgets, owner-level performance | none | read | read | none |
| Debt, valuation, returns (future enrichment) | none | read | none | none |
| Export, user and grant management | none | grant management for the portfolio | export only | none |

This is a starting guess from the dashboards in the brief. Two things to decide: whether property managers see financials at all, and whether leasing agents ever see tenants (current residents). Permission checks live in the application and in RLS, and tenant PII columns are separate permissions (ADR 0001 section 8), since RLS does not filter columns. Free Supabase Auth is enough (invite-only, email); Forte staff would sign in with email magic link or password and optional MFA.

### Built so far (2026-12-06)

- **Organizations** (one per customer) in one pooled database. Isolation is row-level security on every table plus `security_invoker` views; the app runs as `ream_app` with `app.org_id` set per transaction.
- **Roles**: the four above plus admin, several per person. Pages and write actions ask for a permission (`src/lib/auth/permissions.ts`, which now holds the matrix). Admins can view the app as any role.
- **Sign-in**: Supabase Auth, emailed link or code, no passwords. Membership by address grants access, and only a session that proves the inbox counts.
- **Not built**: property-level grants, column-level PII limits (`docs/TODO.md`).

## 10. Decisions recorded and open items

**Decided (2026-12-04)**
- **Scope:** the Warray property group in Forte's AppFolio account, selected by group at ingest.
- **Repo:** public, no data, proprietary LICENSE modelled on Hub's (copyright holder to be confirmed, since Hub's is Quill & Cup LLC), so CI is free. Public-repo hygiene rules are copied from Hub.
- **Shared code:** copy-first, extract later.
- **Supabase:** Free plan to start, new project.
- **Roles:** property manager, asset manager, accountant, leasing agent. Forte staff may log in.
- **Data:** only in the database, never in the repo.
- **License holder:** Cody Ray, for now (`LICENSE` is Hub's text adapted).
- **Hosting:** Vercel free tier, under the codyaray team.
- **Forte's okay:** yes, for exploration. Production use and Forte staff logins are not yet covered.

### Reports API: what we know (third-party, unofficial; verify by live call)

Official docs are not public; credentials come from AppFolio under General Settings, Manage API Settings, Reports API Credentials. The best source found is an [unofficial gist of the v2 reference](https://gist.github.com/omnimaxxing/2b016c518b4063fd536549b12694b7b7) (June 2025; partly read through a summary), and an [MCP server project](https://glama.ai/mcp/servers/NightSquawk/appfolio-mcp-server) claiming 137 read-only reports.

- **Call shape:** `POST https://<subdomain>.appfolio.com/api/v2/reports/<report>.json`, Basic auth, `Content-Type: application/json` (otherwise 406). Credentials go in the Authorization header, not the URL.
- **Filters:** most reports take `property_visibility` (active, hidden, all) and `properties: {properties_ids, property_groups_ids, portfolios_ids, owners_ids}`. So the Warray group can be selected **by property group id** in the request, and the group id comes from the Property Group Directory report.
- **Paging:** large results include `next_page_url`, up to 5,000 rows a page, valid 30 minutes, **no filters on the follow-up call**, and follow-ups are not rate limited. `paginate_results=false` returns everything but can time out.
- **Rate limit:** 7 requests per 15 seconds (one source, unverified). 429 on excess.
- **Formats:** money as two-decimal strings (parse as decimal, never float), dates ISO, datetimes UTC.
- **Reports relevant to us:** property, unit and group directories; rent roll; general ledger (with `updated_at_from/to`, which gives incremental sync); trial balance; income statement and 12-month; cash flow; balance sheet; budget comparative and forecast; aged receivables; unpaid balances by month; charge detail; income register; bill detail; vendor ledger and directory; work order; unit turn detail; rental applications; chart of accounts; loans (**a possible source for debt**, to check).
- **Not property-filterable** (per the gist): chart of accounts, bank account association, deposit register, vendor directory, vendor 1099, inventory. Chart of accounts is Forte-wide structure, and vendors are Forte's, not Warray's, so we ingest vendors only when a Warray bill or work order references them, and never the 1099 and taxpayer-id data.
- **Unknown until a live call:** historical depth, data freshness, exact column names, and whether row-level reports (general ledger, rent roll) are complete enough to build Silver from, or only statements.

The discovery spike now has concrete targets: resolve the Warray group id, then call each relevant report for the group over a short range and record columns, counts and timings. Findings in `docs/` are shapes only.

**Still open**
1. **Warray group id.** Not needed from you: the spike lists property groups and you pick the right one from names.
2. **Role matrix** in section 9.
3. **Forte** consent beyond exploration (production use, staff logins).
