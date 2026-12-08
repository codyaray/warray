// Set up the app's two restricted database logins on this machine (local database only). Safe to run again: a login
// that already works is kept, so other worktrees' settings stay valid. Prints no passwords.
//
//   node --env-file=.env.local scripts/db-logins.ts
//
// Writes APP_DATABASE_URL, AUTH_DATABASE_URL, the local Supabase URL and anon key (for sign-in) and, once, a private
// Vault key (SUPABASE_DB_ROOT_KEY, applied when Supabase is next started) to .env.local, both here and in the main checkout, which new worktrees
// copy. Apply migrations first.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { envValue, vaultKey, withEnv } from "./env-file.ts";

const owner = process.env.DATABASE_URL ?? "";
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(owner)) throw new Error("DATABASE_URL must be the local database");

const mainCheckout = path.dirname(execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { encoding: "utf8" }).trim());
const files = [...new Set([path.join(mainCheckout, ".env.local"), path.resolve(".env.local")])];
const read = (f: string) => (existsSync(f) ? readFileSync(f, "utf8") : "");

async function signsIn(url: string, role: string): Promise<boolean> {
  const client = new pg.Client({ connectionString: url });
  try {
    await client.connect();
    return (await client.query("select session_user as name")).rows[0].name === role;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => {});
  }
}

const db = new pg.Client({ connectionString: owner });
await db.connect();
const values: Record<string, string> = {};
try {
  for (const [key, role] of [["APP_DATABASE_URL", "ream_app"], ["AUTH_DATABASE_URL", "ream_auth"]]) {
    let url: string | undefined;
    for (const candidate of files.map((f) => envValue(read(f), key))) {
      if (candidate && (await signsIn(candidate, role))) { url = candidate; break; }
    }
    if (!url) {
      const password = randomBytes(24).toString("hex"); // hex only, so safe inside the quotes
      await db.query(`alter role ${role} password '${password}'`);
      const next = new URL(owner);
      next.username = role;
      next.password = password;
      url = next.toString();
      if (!(await signsIn(url, role))) throw new Error(`Could not sign in as ${role}`);
    }
    values[key] = url;
  }
  const stored = (await db.query("select count(*)::int as n from vault.secrets")).rows[0].n as number;
  const vault = vaultKey(files.map((f) => envValue(read(f), "SUPABASE_DB_ROOT_KEY")), stored, () => randomBytes(32).toString("hex"));
  if (vault.key) values.SUPABASE_DB_ROOT_KEY = vault.key;
  if (vault.created) console.log("Made a private Vault key. Restart Supabase (supabase stop, then supabase start) BEFORE saving any credentials.");
  if (!vault.key) console.log("No private Vault key made: secrets are already stored with the default one, and a new key could not read them.");
} finally {
  await db.end();
}

// Ask the running stack, so a changed port or key is picked up.
const status = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
for (const [key, from] of [["NEXT_PUBLIC_SUPABASE_URL", "API_URL"], ["NEXT_PUBLIC_SUPABASE_ANON_KEY", "ANON_KEY"]]) {
  const value = envValue(status, from)?.replace(/^"|"$/g, ""); // status quotes its values
  if (!value) throw new Error(`supabase status did not report ${from}`);
  values[key] = value;
}

for (const file of files) {
  const text = read(file);
  writeFileSync(file, withEnv(text, { DATABASE_URL: envValue(text, "DATABASE_URL") ?? owner, ...values }), { mode: 0o600 });
  console.log(`updated ${file}`);
}
