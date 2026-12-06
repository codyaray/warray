## branch-hygiene

A branch serves one pull request. Once that PR merges, the branch is dead: the repo squash-merges, so `main` has a new commit and the branch's own commits are never merged, and any later push to it is an orphan.

- Start follow-up work on a new branch from `origin/main`: `git switch -c <name> origin/main`.
- If you find yourself with commits on a merged branch, move them: `git switch -c <new-name> origin/main`, `git cherry-pick <commits>`, open a new PR. Don't force-push or "fix" the old branch.
- Local branches and worktrees you didn't create aren't yours to delete. The user removes worktrees when they archive them.
- Deleting a remote branch is shared state: ask first.
