---
paths:
  - "src/**"
  - "tests/**"
  - "supabase/tests/**"
---

## testing-requirements

How to test, in every project. When tests are required and how coverage is gated is in `tests-with-every-change.md`. Stack details come from the bundles a project takes, and what this app must cover is in its `project-testing.md`.

- **Test behavior, not source.** Call the function, render the component, call the handler and assert the outcome. Never read a source file and assert it contains a string.
- **Cover the paths that fail**: not signed in, not allowed, empty, malformed input, and more rows than one page or query returns.
- **No real waits and no real clock.** Pin "now" with a fake clock; sleeps and deadlines advance virtual time.
- **No live outside services.** Replace them with fakes at one boundary. An integration test may use the local database.
- **Tests don't depend on each other or on leftover data**: each creates what it needs, scopes its assertions to that, and cleans up or rolls back.
- **Fake data only** (`public-repo-hygiene.md`).
