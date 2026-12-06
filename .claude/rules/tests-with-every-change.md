## tests-with-every-change

Every change that adds or alters behavior ships with tests, in the same commit or PR. Run the project's test command before committing (`project-checks.md`).

- **Pure logic**: unit tests with obviously fake data.
- **A bug fix** adds the test that would have caught it.
- **Don't loosen or delete a test to get green.** Fix the code, or say why the expectation changed.
- Where a thing can't be tested automatically (a SQL metric checked against a source system, a visual layout), say how it was checked in the PR or commit message.
