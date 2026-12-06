## no-hardcoded-config

Don't hardcode configuration in code: not an account or group id, a default selection, a rate, a threshold that is really a setting, an email or a URL. Hardcoded values go stale, can't change without a deploy, and some (names, ids) must not be in a public repo at all (`public-repo-hygiene.md`).

- **Settings the owner changes** live in the project's database or config store and are edited in the app or by a local statement. The project's `repo-data.md` says where.
- **A client component that needs one** gets it as a prop from the server, never a copy of the value.
- **A migration creates a settings table empty.** It doesn't seed real values.
- **Scripts** take ids as arguments or from `.env.*`, not from constants.
- Constants that are truly fixed definitions are fine in code: formulas, mappings, published figures with their source.
