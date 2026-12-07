## new-env-var

Missing a step when adding an environment variable means a deploy that can't start or a template that drifts.

1. **Is it an env var at all?** A value that is the same everywhere and fine to publish belongs in committed config. Only a secret, or something not fit to publish, is an env var. Never a literal or a fallback in code (`no-hardcoded-config.md`).
2. **Declare it in `config/env-vars.ts`** if it goes anywhere beyond local development: name, `secret` or `config`, and destinations (GitHub, Vercel preview or production, Supabase Vault). A `NEXT_PUBLIC_*` variable is never a secret.
3. **Values live in gitignored files the user owns**: `.env.shared` (same in every environment), `.env.preview` and `.env.prod` (override it), `.env.local` (local development, never synced). Ask for the value; don't invent one, print one or paste one anywhere.
4. **Update `.env.example`** with the name, what it is for and an empty value.
5. **Sync before the code that reads it deploys**: `node scripts/env-sync.ts github|vercel|vault --only=NAME`, with `--dry-run` first. It writes live secrets, so ask unless the user told you to.
