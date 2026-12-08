# Sharing code with Hedgie Hub

> **Status:** living. Review: yearly. What REAM has taken from Hedgie Hub, why, and how to keep the copies honest until they move into a shared package.

## The approach

REAM is the second app on Hub's foundation. Where a piece is generic, REAM **copies Hub's file unchanged** (same path, same name), so a later move into a shared package is a relocation and not a rewrite. Where REAM must differ, the file is adapted and the reason is written down.

- `config/hub-shared.json` lists every copied file, and for each adapted one the reason.
- `pnpm hub:drift` compares each with Hub's copy (Hub at `~/git/quillandcup/hub`, or `HUB_PATH`): identical, adapted with a reason, or drifted without one (exit 1).
- Hub's own unit tests for these files are copied too (`tests/`), so the shared behaviour is covered in REAM the same way it is in Hub. `pnpm test:unit`.

## What is shared today

- **Tables:** `useDataTable`, `useTableSort`, `SortableTh`, `DataTableSearch`, `DataTablePager`, `Pagination`, `TableKeyboardNav` (row keys j, k, arrows, Home, End, Enter, `[` and `]`).
- **Keyboard system:** the shortcut registry, `ShortcutsProvider` and the `?` panel, `Kbd`, `isTypingTarget` and the other guards in `keyboard.ts`, `useComboboxKeys`.
- **Pickers and tabs:** `EntitySearch`, path-based `Tabs` and `tab-routes`, `Tooltip`.
- **Shell:** the sidebar modes (open, icon rail, auto-hide) and mobile drawer, adapted from Hub's admin navigation; the header; the theme provider.
- **Tooling:** Tailwind with Hub's token names, z-layers, container sizes and `fine-pointer` variant; Vitest with Hub's setup.

## Moved to the shared package

`Tooltip`, `Kbd`, the keyboard guards (`keyboard.ts`) and `useHasKeyboard` live in `@codyaray/ui` (`packages/ui` in `codyaray/dev-kit`), with their tests, pinned by tag in `package.json`. The files at their old paths only re-export them, so the copied files that import them stay identical to Hub's. To change one: change it in dev-kit, release a new tag (the package's README), then move the tag here. Hub still has its own copies until it takes the package.

## Differences to resolve when extracting

- The accent token is named `plum` in the shared components. REAM defines `plum` as an alias of its own `accent` scale. In a shared package both apps would use `accent`.
- Hub's shortcut registry lists Hub features (chat, calendar, landing editor). A shared package would let each app register its own groups.
- The sidebar mode is saved on the member's profile in Hub and in a cookie in REAM. The save should be a prop.
- `track` (usage analytics) is a no-op here.

## Not yet taken from Hub

CI and quality gates (knip, jscpd, the quality gate), the `.claude/rules` set and `AGENTS.md`, migration ordering checks and squawk, the docs layout with Status lines and review cadence, config-as-code, public-repo hygiene checks (gitleaks), and the `fast-check` property tests. Each is a separate step.
