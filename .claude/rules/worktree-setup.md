## worktree-setup

Paseo worktrees get `.env.local` and dependencies from the `setup` in `paseo.json`. In any other new worktree, copy the gitignored env files from the repo root so the app and the import scripts can connect: `.env.local` (the local Supabase connection) and, only if you will run an AppFolio import, `.env.prod` (the API credentials). Never print, log, commit or paste their contents. Local Supabase uses ports 56320 to 56329 (`supabase/config.toml`); start it with `supabase start` and apply migrations with `supabase migration up`, never `db reset`.
