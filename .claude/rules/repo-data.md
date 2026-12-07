## repo-data

What is private in REAM, and where its settings live. The shared rules (`public-repo-hygiene.md`, `no-hardcoded-config.md`) point here. The design rule: **the repo holds code and schema; the database holds the data** (`docs/ARCHITECTURE_PROPOSAL.md`).

**Private (never in the repo or on GitHub)**
- AppFolio data of any kind: tenant, owner, vendor or staff names; unit-level addresses; rents, balances, loan figures or any amount tied to a real property; bill, work-order or ledger rows.
- The AppFolio database subdomain, client id and secret (`.env.prod`), and property, unit, tenant or property-group ids that belong to a real account.
- Screenshots of the app showing real data, CSV or SQL exports, anything under `.local-data/`.

**Where settings live (local database, schema `app`, each row belonging to one organization)**
- `app.settings`: numeric assumptions (cap rates, target LTV and DSCR, refinance rate).
- `app.property_inputs`: per-property values AppFolio can't supply (value, loan balance, prepayment end).
- `app.property_groups`: group names and which one the dashboards open on.
- `app.job_names`: names and types given to jobs.
- They are entered at `/inputs`, on the job page, or by a local statement. Migrations create these tables empty; `app.create_org` seeds a new organization's settings and cost-type rules from generic defaults.
- `app.orgs`, `app.users`, `app.memberships`: managed with `scripts/org.ts`. Member emails are private.

**Fixtures**: made-up names and round amounts only ("Ada Example", `unit-101`).
