## ship-via-pr

Finished work lands through a pull request, not a push to `main`, wherever the project has a remote and branch protection. What counts as "ready" (typecheck, tests, drift checks) is in the project's own `project-checks.md`.

1. **Work in your own worktree on a branch**, never in the main checkout (other sessions leave work in progress there). Copy env files per the project's `worktree-setup.md`.
2. **Before opening the PR**: run the project's checks (`project-checks.md`).
3. **Commit with explicit paths** (`git add <files>`), not `git commit -a` or `git add -A`. Don't commit one-off data scripts, exports, query output or private data (`public-repo-hygiene.md`).
4. **Open the PR** with a description that says what changed and why, and keep it accurate as it changes (`pr-feedback.md`). Open a draft if it shouldn't merge on green: where the branch has required checks, auto-merge is turned on for every non-draft PR.
   Branch protection and repo settings come from `config/github.json` (`node scripts/github-config.ts diff`); `push` changes the live repo, so ask first.
5. **Split big changes** into smaller PRs that build on each other and merge in order.
6. **Don't ask whether to open a PR.** "Commit and PR" is the default ending of a task. Do ask before anything hard to undo: force-pushing a shared branch, deleting branches or worktrees you didn't create, or writing to a production system.
7. **A merge isn't done until CI on `main` is green.** Watch the run (`gh run list --branch main --limit 5`, then `gh run watch <run-id> --exit-status` in the background, then read `gh run view <run-id> --json conclusion`; the exit code alone has been wrong). A `cancelled` run is not a pass: watch the newer run that contains your commit. Report the outcome plainly.
8. **After the main run succeeds**, clean up as `branch-hygiene.md` says, and put follow-up work on a new branch from `origin/main`.

If the user says "merge to main" or "push to main", open the PR instead. A project with no remote yet commits on its working branch and says so.

A "Sync from dev-kit" PR brings shared files up to date. Rule-only ones merge by themselves; a draft one carries scripts, workflows or config, which can use the repo secrets, so read the diff and leave marking it ready to the user.
