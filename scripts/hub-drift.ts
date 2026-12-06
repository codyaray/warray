// Which files copied from Hedgie Hub still match Hub's copy?
//   node scripts/hub-drift.ts            (Hub at ~/git/quillandcup/hub, or HUB_PATH=/path/to/hub)
// Prints identical, adapted (differs, and the reason on record), and unexplained drift. Exits 1 on unexplained drift
// or a missing file, so it can run in CI or before a change to a shared file.
import { readFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const hub = process.env.HUB_PATH ?? join(homedir(), "git/quillandcup/hub");
if (!existsSync(hub)) { console.error(`Hub not found at ${hub}. Set HUB_PATH.`); process.exit(2); }
const manifest = JSON.parse(readFileSync("config/hub-shared.json", "utf8")) as { files: string[]; adapted: Record<string, string> };

let identical = 0; const adapted: string[] = [], drift: string[] = [], missing: string[] = [];
for (const file of manifest.files) {
  const mine = existsSync(file) ? readFileSync(file, "utf8") : null, theirs = existsSync(join(hub, file)) ? readFileSync(join(hub, file), "utf8") : null;
  if (mine === null || theirs === null) { missing.push(file); continue; }
  if (mine === theirs) identical++;
  else if (manifest.adapted[file]) adapted.push(file);
  else drift.push(file);
}
console.log(`${identical} identical to Hub, ${adapted.length} adapted (reason on record), ${drift.length} drifted without a reason, ${missing.length} missing.`);
for (const f of adapted) console.log(`  adapted: ${f}\n           ${manifest.adapted[f]}`);
for (const f of drift) console.log(`  DRIFT:   ${f}`);
for (const f of missing) console.log(`  MISSING: ${f}`);
process.exit(drift.length || missing.length ? 1 : 0);
