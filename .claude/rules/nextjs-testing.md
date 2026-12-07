---
paths:
  - "src/app/**"
  - "src/components/**"
  - "tests/**"
---

## nextjs-testing

Vitest with React Testing Library.

- **Components**: `tests/components/*.test.tsx`, with `// @vitest-environment jsdom` as the first line. Render, interact (`userEvent`) and assert on the DOM.
- **Server-component pages**: `tests/components/pages/`. Await the page's default export with its props, then render the result: `render(await Page({ searchParams: Promise.resolve({}) }))`. Mock the session, data and action modules.
- **Route handlers and server actions**: import and call them in process, so coverage counts them. Don't start the app server for a unit test. Cover refused access and a malformed body (400, not a crash).
- **Logic** in a page or component that takes real thought moves to `src/lib/` and is tested there.
