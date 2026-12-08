# REAM

Real estate asset management platform for Warray Ventures. Read-only on AppFolio. See `docs/ARCHITECTURE_PROPOSAL.md`.

**This repo holds code only.** Tenant and financial data lives in the database, never in git.

## Local exploration setup

```bash
cp .env.example .env.prod        # AppFolio credentials (gitignored)
supabase start -x imgproxy,edge-runtime,logflare,vector,realtime,storage-api,studio
supabase migration up            # local Postgres on port 56322
pnpm install
echo 'DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:56322/postgres' > .env.local   # first time only
node --env-file=.env.local scripts/db-logins.ts   # the app's database logins, sign-in settings and Vault key; safe to run again
# first time only: supabase stop, then the supabase start above, so the new Vault key takes effect
node --env-file=.env.local scripts/org.ts grant default <your email> admin   # first time only
pnpm dev                         # http://127.0.0.1:3100

# save the AppFolio credentials, encrypted, for the organization (or enter them at /settings/appfolio)
node --env-file=.env.prod --env-file=.env.local scripts/org.ts set-appfolio default

# find the property group, then import it into the local bronze schema
node --env-file=.env.local scripts/appfolio-discover.ts groups --match warray
node --env-file=.env.local scripts/appfolio-import.ts --group <id> [--resume]
```

## Every night

```bash
node --env-file=.env.local scripts/nightly-import.ts   # every organization with saved credentials, every group in app.property_groups
node scripts/schedule-import.ts install [--hour 2]     # run it daily on this Mac (launchd); also: status, uninstall
```

An ordinary night asks for the last 3 months of the monthly reports (`--months`) and everything else in full; a group's whole history is fetched again when it is about a week old (`--full-every-days`). Install from the main checkout, after `supabase migration up`, and again after changing the Node version. It runs whatever is checked out there, and needs Docker and Supabase running. Results: `.local-data/nightly-import.log`, a notification on failure, and a warning in the app when data is over 36 hours old or a report failed.

## The Vault key

Saved AppFolio credentials are encrypted with `SUPABASE_DB_ROOT_KEY` from `.env.local`; without it the Supabase CLI uses a key that is public. The stack takes it from the directory you run `supabase start` in, so start it from a checkout whose `.env.local` has the line. Started without it, nothing is lost: restart from the right checkout. If the key itself is lost, enter the credentials again. It protects copies of the database, not against someone who can read your files.

## Signing in

Sign-in is an emailed link or 6-digit code (Supabase Auth), with no passwords. Locally the email is not sent: read it at http://127.0.0.1:56324. Only members of an organization get in. After a change to `supabase/config.toml`, restart the stack (`supabase stop`, then the `supabase start` above; the data is kept).

To skip sign-in under `pnpm dev`, set `REAM_DEV_USER_EMAIL` in `.env.local` to a member's address.

## Organizations and roles

Each customer is an organization; row-level security keeps their data apart. Admins can see the app as any role from the header. The app still runs against a local database only.

```bash
# Admins can rename the organization and manage members on /settings. New organizations are created here.
node --env-file=.env.local scripts/org.ts list
node --env-file=.env.local scripts/org.ts rename default "<your organization>"
node --env-file=.env.local scripts/org.ts grant <slug> <email> <role>   # admin, property_manager, asset_manager, accountant, leasing_agent
```

With more than one organization, the importer and discovery need `--org <slug>` and use only that organization's saved AppFolio credentials.

## Exploring the data

Explore with SQL: `docker exec -it supabase_db_ream psql -U postgres` (tables `bronze.appfolio_report_rows`, `bronze.sync_runs`).
`.env.local` holds the local connection strings: `DATABASE_URL` (owner, for migrations and scripts) and the app's `APP_DATABASE_URL` and `AUTH_DATABASE_URL`. The importer refuses a non-local database unless `--allow-remote` is passed.
