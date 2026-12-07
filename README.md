# REAM

Real estate asset management platform for Warray Ventures. Read-only on AppFolio. See `docs/ARCHITECTURE_PROPOSAL.md`.

**This repo holds code only.** Tenant and financial data lives in the database, never in git.

## Local exploration setup

```bash
cp .env.example .env.prod        # AppFolio credentials (gitignored)
supabase start -x imgproxy,edge-runtime,logflare,vector,realtime,storage-api,mailpit,studio
supabase migration up            # local Postgres on port 56322
pnpm install
echo 'DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:56322/postgres' > .env.local   # first time only
node --env-file=.env.local scripts/db-logins.ts   # the app's two restricted logins; safe to run again

# find the property group, then import it into the local bronze schema
node --env-file=.env.prod scripts/appfolio-discover.ts groups --match warray
node --env-file=.env.prod --env-file=.env.local scripts/appfolio-import.ts --group <id> [--resume]
```

## Organizations and roles

Each customer is an organization; row-level security keeps their data apart. There is no sign-in yet, so run it locally only. The app opens as admin of every organization (the header's role menu shows what each role sees), or as one member if `REAM_DEV_USER_EMAIL` is set.

```bash
# Admins can rename the organization and manage members on /settings. New organizations are created here.
node --env-file=.env.local scripts/org.ts list
node --env-file=.env.local scripts/org.ts rename default "<your organization>"
node --env-file=.env.local scripts/org.ts grant <slug> <email> <role>   # admin, property_manager, asset_manager, accountant, leasing_agent
```

With more than one organization, the importer needs `--org <slug>`.

## Exploring the data

Explore with SQL: `docker exec -it supabase_db_ream psql -U postgres` (tables `bronze.appfolio_report_rows`, `bronze.sync_runs`).
`.env.local` holds the local connection strings: `DATABASE_URL` (owner, for migrations and scripts) and the app's `APP_DATABASE_URL` and `AUTH_DATABASE_URL`. The importer refuses a non-local database unless `--allow-remote` is passed.
