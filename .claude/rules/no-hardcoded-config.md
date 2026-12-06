## no-hardcoded-config

Don't hardcode configuration values in the code: not an AppFolio property-group id or name, a default scope, a rate, a threshold that is really a setting, an email or a URL. Hardcoded values go stale, can't be changed without a deploy, and some (names, ids) must not be in a public repo at all (`public-repo-hygiene.md`).

- **Settings the owner changes** live in the local database: `app.settings` (numbers), `app.property_groups` (group names and the default view), `app.property_inputs` (per-property values), `app.job_names`. They are entered in the app (`/inputs`) or by a local statement, and read through the server.
- **A client component that needs one** gets it as a prop from the server layout (for example `ScopePicker` receives `defaultId`), never a copy of the value.
- **A migration creates the table empty.** It doesn't seed real values.
- **Scripts** take ids as arguments or from `.env.*` (`--group 5`), not from constants.
- Constants that are truly fixed definitions are fine in code: account-class mappings, metric formulas, published benchmark figures with their source (`src/lib/benchmarks.ts`).
