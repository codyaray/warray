## tests-with-every-change

Every change that adds or alters behavior ships with tests, in the same commit or PR. Run the project's test command before committing (`project-checks.md`).

- **Pure logic**: unit tests with obviously fake data.
- **Write them before opening the PR**, not after CI fails. New route, server action, lib function or component gets a test of its own; "covered indirectly" doesn't count unless you checked the coverage.
- **Test behavior**: render and interact, call the handler, assert the outcome, including the failure and edge paths you added.
- **A bug fix** starts with a test that fails without the fix.
- **Don't loosen or delete a test to get green.** Fix the code, or say why the expectation changed.
- Where a thing can't be tested automatically (a SQL metric checked against a source system, a visual layout), say how it was checked in the PR or commit message.

**Where a project has `config/coverage.json`, CI enforces this** (`scripts/coverage-report.ts`): added lines under `src/` must reach `patchMin`, and no area may fall under its floor. Check locally before pushing: `pnpm test:coverage`, then `node scripts/coverage-report.ts --suite unit=coverage/unit --patch-base origin/main` (it compares commits, so commit first).
- Never lower `patchMin` or a floor, or widen the coverage excludes, to get a change through. Raise floors when coverage has risen.
- The `skip-patch-coverage` label needs the user's approval every time, only for lines that can't be hit. Never add it yourself; once approved, add it with a PR comment giving the reason.
