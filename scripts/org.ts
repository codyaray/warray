// Manage organizations and who belongs to them (local database). There is no admin screen yet.
//
//   node --env-file=.env.local scripts/org.ts list
//   node --env-file=.env.local scripts/org.ts create <slug> "<name>"
//   node --env-file=.env.local scripts/org.ts rename <slug> "<name>"
//   node --env-file=.env.local scripts/org.ts grant  <slug> <email> <role>
//   node --env-file=.env.local scripts/org.ts revoke <slug> <email> <role>
//
// Save an organization's AppFolio credentials from the APPFOLIO_* environment variables (never from arguments):
//
//   node --env-file=.env.prod --env-file=.env.local scripts/org.ts set-appfolio <slug>
import pg from "pg";
import { envCredentials, saveCredentials } from "../src/lib/appfolio-credentials.ts";

const [command, slug, a, b] = process.argv.slice(2);
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(process.env.DATABASE_URL ?? "")) throw new Error("local database only");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

const orgId = async () => {
  const { rows } = await db.query("select id from app.orgs where slug = $1", [slug]);
  if (!rows.length) throw new Error(`No organization "${slug}"`);
  return rows[0].id as string;
};

try {
  if (command === "list") {
    console.table((await db.query("select o.slug, o.name, count(distinct m.user_id)::int members from app.orgs o left join app.memberships m on m.org_id = o.id group by o.id order by o.slug")).rows);
  } else if (command === "create" && slug && a) {
    await db.query("select app.create_org($1, $2)", [slug, a]);
  } else if (command === "rename" && slug && a) {
    await db.query("update app.orgs set name = $2 where id = $1", [await orgId(), a]);
  } else if (command === "grant" && slug && a && b) {
    const org = await orgId();
    const user = await db.query("insert into app.users (email) values (lower($1)) on conflict (email) do update set email = excluded.email returning id", [a]);
    await db.query("insert into app.memberships (org_id, user_id, role) values ($1, $2, $3) on conflict do nothing", [org, user.rows[0].id, b]);
  } else if (command === "revoke" && slug && a && b) {
    await db.query("delete from app.memberships m using app.users u where m.user_id = u.id and m.org_id = $1 and u.email = lower($2) and m.role = $3", [await orgId(), a, b]);
  } else if (command === "set-appfolio" && slug && !a) {
    const credentials = envCredentials(process.env);
    if (!credentials) throw new Error("APPFOLIO_DATABASE_SUBDOMAIN, APPFOLIO_CLIENT_ID and APPFOLIO_CLIENT_SECRET are missing or invalid (see .env.example).");
    await saveCredentials(db, await orgId(), credentials);
    console.log(`Saved the AppFolio credentials of ${slug}.`);
  } else {
    throw new Error("usage: org.ts list | create <slug> <name> | rename <slug> <name> | grant|revoke <slug> <email> <role> | set-appfolio <slug>");
  }
} finally {
  await db.end();
}
