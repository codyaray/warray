## tests-with-every-change

Every change that adds or alters behavior ships with tests, in the same PR. Run `pnpm test:unit` before committing.

- **Pure logic** (period parsing, scope parsing, formatting, metric calculations that can be separated from SQL): unit tests under `tests/lib/`, with obviously fake data.
- **Components**: React Testing Library under `tests/components/`, with `// @vitest-environment jsdom` as the first line. Files copied from Hub keep Hub's tests (`docs/HUB_SHARING.md`).
- **SQL views and metrics**: today these are checked by reconciling against AppFolio's own reports (`verify-against-prod.md`) and noted in `docs/METRICS.md`. A metric that has a known definition (economic occupancy, DSCR, FIFO allocation) gets a test on the pure part, or a note saying why not.
- **A bug fix** adds the test that would have caught it.
- Don't loosen or delete a test to get green; fix the code or say why the expectation changed.
