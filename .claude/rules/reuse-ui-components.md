---
paths:
  - "src/components/**"
  - "src/app/**/*.tsx"
---

## reuse-ui-components

Before writing a component, hook or helper, look for the existing one. Most of the UI is copied from Hedgie Hub and kept byte-identical where possible (`docs/HUB_SHARING.md`, `pnpm hub:drift`), so a fix made in either app can be carried across.

- **Tables**: `DataTable` (server) into `DataGrid` (client) from `src/components/ui.tsx` and `DataGrid.tsx`: search, sort, paging and j/k row keys come with it. Don't hand-roll a `<table>` for data a user would search or sort (`plain` is for short fixed tables).
- **Pickers**: `EntitySearch` is the base for any search-and-pick box (`ScopePicker`, `UnitPicker`). Extend it; don't add another standalone one.
- **Lists under a text box**: `useComboboxKeys` owns the keys, IME guard and ARIA wiring. Never write that key handling by hand.
- **Tabs**: `Tabs` with path-based routes (`tabbed-pages.md`).
- **Cards, tiles, callouts, charts**: `Card`, `Tile`, `Callout` in `ui.tsx`; `Chart` and `Pivot` for charts. A number that links somewhere uses the trace guide (`src/lib/traces.ts`) so it lands on the exact row.
- **Colors**: use the Tailwind tokens in `config/tailwind.ts` and the chart palette variables in `globals.css`; don't introduce new colors inline.
- **Symmetric features share code.** When two views mirror each other (a property view and a portfolio view of the same metric), they use one function and parallel names so they can't drift. Fix both together.
- **Shared package**: `Tooltip`, `Kbd`, the keyboard guards and `useHasKeyboard` live in `@codyaray/ui` (dev-kit's `packages/ui`). Change them there; the files here only re-export them.
- **Copying from Hub**: copy first, extract to a shared package only when both apps have a concrete use. Record each copied file in `config/hub-shared.json` and say why when it differs.
