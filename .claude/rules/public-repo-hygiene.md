## public-repo-hygiene

The repo is public, and so are its commit history, pull requests, PR descriptions and comments, and anything pushed to a branch (even one deleted later may be cached or forked). Deleting something doesn't take it back, and a history rewrite is expensive. So check before you write, not after. The whole design depends on it: **the repo holds code and schema, the database holds the data** (`docs/ARCHITECTURE_PROPOSAL.md`).

**Never put these anywhere in the repo or on GitHub** (code, comments, tests and fixtures, docs, migrations, commit messages, PR titles and descriptions, review replies, issues):
- AppFolio data of any kind: tenant, owner, vendor or staff names; addresses with unit numbers; rents, balances, loan figures or any amount tied to a real property; bill, work-order or ledger rows.
- Non-public ids: the AppFolio database subdomain, client id and secret, property, unit, tenant or property-group ids that belong to a real account, tokens, keys, webhook URLs.
- Exports and files: spreadsheets, CSVs, database dumps, query results, screenshots of the app showing real data.

**What to do instead**
- **Tests and fixtures**: obviously fake data ("Ada Example", `unit-101`, round made-up amounts). Match the existing fixtures in `tests/`.
- **Docs and comments**: describe a finding by its shape and counts, not the rows ("one building shows negative operating cash because of a card repayment"), and refer to config by name, not value ("see `APPFOLIO_CLIENT_ID` in `.env.prod`").
- **Config values** that aren't public (property groups, names, defaults, loan terms) live in the local database (`app.*` tables, entered in the app or by a local statement), never in a constant in the code (`no-hardcoded-config.md`). Migrations create empty tables; they don't seed real values.
- **A one-off script that needs real names or ids**: run it locally, then delete it. Don't commit a "sanitized" copy. If a script has to stay, it takes its ids as arguments or from `.env.*`.
- **Data the user pastes or shows in a prompt or screenshot**: use it for the task, but don't copy it into a file, a test, a commit or a PR. Summarize with counts.
- **Reading AppFolio or the local database**: report counts, shapes and totals when you write anything that lands in the repo. Names and rows stay in the conversation and the database.

**If something already got committed or pushed**: stop, don't add more commits over it, and tell the user what and where. Removing it from history is their call (it means rewriting history and force-pushing). Don't try to fix it silently.

**Local processes**: you may only stop what you started. Kill a server by its PID or task id, never `pkill -f "next dev"` or another broad pattern, which also kills the user's own dev server. Check `lsof -i :<port>` first.
