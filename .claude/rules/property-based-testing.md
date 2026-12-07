---
paths:
  - "tests/**"
  - "src/lib/**"
---

## property-based-testing

A property-based test (`fast-check`) states a rule that must hold for **any** input and lets the library try hundreds. It doesn't replace example tests: those say what the behavior is, a property says what can never go wrong.

**Use one when the code is pure (no database, network or real clock) and**
- takes untrusted input and must not throw or emit something unsafe (sanitizers, parsers, token checks, URL and filename builders);
- round-trips or is idempotent (`parse(format(x))`, `normalize(normalize(x))`);
- has invariants over numbers, dates or lists (chunks concatenate back, totals reconcile, a role never grants above itself);
- must give the same result whatever the order or duplicates.

**Don't** use one when the only property is a re-implementation of the code, for UI, where one example is the whole specification, or to satisfy the coverage gate.

**How**
- `tests/lib/<name>-fuzz.test.ts`, `fc.assert(fc.property(...), { numRuns: 200 to 500 })`, each file well under a second. Add `fast-check` when a project writes its first.
- Generate hostile input on purpose: join `fc.constantFrom(...)` fragments (`javascript:`, `..`, `%2e`, `//`, `<script`) with random strings.
- **A failure is a finding.** Fix the code and pin the shrunk counterexample as an ordinary test. If it can't be fixed now, record it (`defer-to-todo.md`).
- Never narrow a property, lower `numRuns` or filter inputs just to pass.
