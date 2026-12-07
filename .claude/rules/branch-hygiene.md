## branch-hygiene

A branch serves one pull request. Once that PR merges, the branch is dead: the repo squash-merges, so `main` has a new commit and the branch's own commits are never merged, and any later push to it is an orphan.

- Start follow-up work on a new branch from `origin/main`: `git switch -c <name> origin/main`.
- If you find yourself with commits on a merged branch, move them: `git switch -c <new-name> origin/main`, `git cherry-pick <commits>`, open a new PR. Don't force-push or "fix" the old branch.
- Local branches and worktrees you didn't create aren't yours to delete. The user removes worktrees when they archive them.
- Deleting a remote branch is shared state: ask first.
- Run `git branch --show-current` right before you push or open a PR. Paseo creates a worktree on a placeholder branch named like the folder and may rename it after the first prompt.

**Archiving a Paseo worktree cleans up after it** (the `teardown` in `paseo.json`), so don't prune at the end of a task or ask the user whether to:
- `scripts/prune-branches.ts --apply --mine` deletes the local branches this worktree has been on whose PR merged at exactly that commit, or whose commits are all in `origin/main`. It keeps anything with an open PR, checked out elsewhere, or with commits of its own.
- `scripts/worktree-teardown.ts --apply` stops a Supabase stack the worktree ran under its own `project_id` (never the shared one) and removes finished subagent worktrees, keeping their branches.

A worktree you created yourself with `git worktree add` you remove once its branch has merged. Leftovers from worktrees already gone need `node scripts/prune-branches.ts` (a dry run), then `--apply`.
