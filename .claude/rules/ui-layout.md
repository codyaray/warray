---
paths:
  - "src/app/**/*.tsx"
  - "src/components/**"
  - "config/tailwind.ts"
  - "tests/lib/z-layers.test.ts"
  - "tests/lib/viewport-layouts.test.ts"
---

### Responsive Layout: Viewport for the Shell, Container Queries Inside It

**RULE**: Viewport breakpoints (`sm:`/`md:`/`lg:`/`xl:`) decide the app shell only; a layout *inside the content area* that depends on how much room it has uses container queries: `@container` on a wrapper, and the *named* sizes from `theme.extend.containers` in `config/tailwind.ts` on children (`@pair:`, `@cards:`, `@split:`, `@columns:`, `@outline:`, from the `@tailwindcss/container-queries` plugin; the app is on Tailwind 3.4). Never the plugin's default sizes (`@md:`, `@3xl:`) or `@[62rem]:` literals: `tests/lib/container-sizes.test.ts` fails on them, so every page reflows at the same widths. `tests/lib/viewport-layouts.test.ts` likewise fails on a viewport `sm:`/`md:`/`lg:`/`xl:` `flex-row`, `flex-col`, `flex-wrap`/`flex-nowrap`, `grid-cols-*` or column/row placement in `app` or `components`, unless the file is in its allowlist with a reason (today only `ConsentBanner`, which is `fixed` to the window); visibility, spacing and text variants (`lg:hidden`, `sm:p-6`) are not checked. Write them mobile-first: the plugin has no `@max-*` variants, so the small-screen style is the base and the named size overrides it. A container can't query itself, so the `@container` goes on a wrapper around the element that changes, and never on an ancestor of `fixed` overlays (it contains them).

**Why**: The content area is narrower than the window by the sidebar's width. A page that picks its own viewport breakpoint has to guess what the shell is doing, and the guesses drift: the lesson page moved its outline into a side column at `lg` (1024px) while the sidebar was still visible until `md` (768px), so from 768-1023px the video was squeezed between two panels.

- The sidebar shows from `lg` and becomes a hamburger menu below it (`src/components/AppNavigation.tsx`, `src/components/MobileMenuButton.tsx`: change both together). The shell is `h-dvh overflow-clip` with `min-h-0` on the sidebar and its nav, so the link list scrolls inside the sidebar and nothing can scroll the shell itself.
- Until a page is converted to container queries, a side column next to the main content must start at a viewport breakpoint at which the sidebar is already shown *and* enough room is left (the sidebar is 16rem wide).
- Mobile-first: base styles for small screens, then add `sm:`/`md:`... as it grows. Don't pick a layout in JavaScript (`useMediaQuery`): it flashes and mismatches on hydration.
- Check a layout change at widths just either side of every breakpoint it touches (e.g. 700, 800, 1000, 1100px), not just phone/tablet/desktop; the squeezed zone sits between two breakpoints.

### Stacking Order: Named Layers, Never Numbers

**RULE**: Use a named z-index layer from `theme.extend.zIndex` in `config/tailwind.ts` (`z-raised`, `z-float`, `z-sticky`, `z-dropdown`, `z-shell`, `z-overlay`...), never `z-30` or `z-[55]`: a numeric `z-*` is a bug. A positioned element with a z-index makes a stacking context, so a popover inside the header ranks as the header; that is why `z-shell` is above `z-sticky` and `z-dropdown`. Which layer is for what, and the portal and `isolate` rules: `docs/architecture/Z_LAYERS.md`.
