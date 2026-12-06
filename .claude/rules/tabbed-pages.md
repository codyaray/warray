---
paths:
  - "src/lib/tab-routes.ts"
  - "src/app/**/tabs.ts"
  - "src/app/**/*Page.tsx"
---

## tabbed-pages

**RULE**: A tabbed page's tabs are URL paths, never `?tab=`: the first tab at the base path, the rest at `<basePath>/<id>` (`/jobs`, `/jobs/turns`). See `src/lib/tab-routes.ts` (copied from Hub).

- The page's content lives in a shared server component taking `tab` (for example `src/app/jobs/JobsPage.tsx`), with the tab list exported from it and the tab ids in a plain module, not a `"use client"` file.
- One optional catch-all route renders it: `src/app/jobs/[[...tab]]/page.tsx` reads `tab?.[0]`, defaults to the first tab, and calls `notFound()` for an unknown id or extra segments.
- Render `<Tabs basePath="/jobs" initialTab={tab} key={tab} tabs={...}>`: clicks switch instantly on the client and rewrite the path with `history.replaceState`.
- Query params are for state within a tab (`/pnl?g=utilities&period=y25`); switching tabs drops them. The property scope and period are cookies, not params, so they carry across tabs and pages.
