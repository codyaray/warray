## public-repo-hygiene

Assume the repo is public: its commit history, pull requests, PR descriptions and comments, and anything pushed to a branch (even one deleted later may be cached or forked). Deleting something doesn't take it back, and a history rewrite is expensive. Check before you write, not after. What counts as private data in this project is in its `repo-data.md`.

**Never put these anywhere in the repo or on GitHub** (code, comments, tests and fixtures, docs, migrations, commit messages, PR titles and descriptions, review replies, issues):
- Real people's names, email addresses, phone numbers, birthdays, or anything that identifies a person.
- Non-public ids, tokens, keys, secrets, webhook URLs, account or tenant identifiers.
- Exports and files: spreadsheets, CSVs, database dumps, query results, screenshots of real data.

**What to do instead**
- **Tests and fixtures**: obviously fake data ("Ada Example", `member1@example.com`, round made-up amounts). Match the existing fixtures.
- **Docs and comments**: describe a finding by its shape and counts, not the rows, and refer to config by name, not value ("see `API_KEY` in `.env.prod`").
- **Config values** that aren't public live in the gitignored env files or the database, never in code (`no-hardcoded-config.md`).
- **A one-off script that needs real names or ids**: run it locally, then delete it. Don't commit a "sanitized" copy. If a script has to stay, it takes its ids as arguments or from `.env.*`.
- **Data the user pastes or shows in a prompt or screenshot**: use it for the task, but don't copy it into a file, a test, a commit or a PR. Summarize with counts. If the user says "do not store", that is final.
- **Reading production**: report counts and shapes, not rows.

**If something already got committed or pushed**: stop, don't add more commits over it, and tell the user what and where. Removing it from history is their call (it means rewriting history and force-pushing). Don't try to fix it silently.

**Local processes**: you may only stop what you started. Kill a server by its PID or task id, never `pkill -f "next dev"` or another broad pattern, which also kills the user's own dev server. Check `lsof -i :<port>` first.
