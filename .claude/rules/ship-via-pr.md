## ship-via-pr

Finished work lands through a pull request, not a push to `main`. REAM is a public repo, so everything in a PR is public (`public-repo-hygiene.md`).

1. **Work in your own worktree on a branch**, never in the main checkout (other sessions leave work in progress there). Copy the env files per `worktree-setup.md`.
2. **Before opening the PR**: `pnpm typecheck`, `pnpm test:unit`, and `pnpm hub:drift` if you touched a file copied from Hub (`docs/HUB_SHARING.md`). If you added a migration, apply it locally with `supabase migration up` and check the new views with a read-only query (`scripts/q.ts`).
3. **Commit with explicit paths** (`git add <files>`), not `git commit -a` or `git add -A`. Don't commit one-off data scripts, exports, query output or anything from AppFolio.
4. **Open the PR** with a description that says what changed and why, and keep it accurate as it changes (`pr-feedback.md`). Open a draft if it shouldn't merge on green.
5. **Split big changes** into smaller PRs that build on each other and merge in order.
6. **Don't ask whether to open a PR.** "Commit and PR" is the default ending of a task. Do ask before anything that is hard to undo: force-pushing a shared branch, deleting branches or worktrees you didn't create, or running a write against AppFolio (REAM never writes to it) or any non-local database.
7. **A merge isn't done until CI on `main` is green.** Watch the run (`gh run list --branch main --limit 5`, then `gh run watch <run-id> --exit-status` in the background, then read `gh run view <run-id> --json conclusion`; the exit code alone has been wrong). A `cancelled` run is not a pass: watch the newer run that contains your commit. Report the outcome plainly ("PR #N merged, main green" or "merged but the main run failed at <step>").
8. **After the main run succeeds**, clean up as `branch-hygiene.md` says, and put follow-up work on a new branch from `origin/main`, never on the merged one.

If the user says "merge to main" or "push to main", open the PR instead. Until a remote and branch protection exist (not set up yet; see `docs/TODO.md`), commit on the working branch and say so.
