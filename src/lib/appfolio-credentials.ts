// AppFolio Reports API credentials: what is acceptable, and which ones a script may use for an organization.
// Used by the settings page and, through a relative import, by scripts/: keep it free of imports and of "@/" paths.
// Nothing here may put a client id or secret into an error message.

export interface AppFolioCredentials {
  subdomain: string;
  clientId: string;
  clientSecret: string;
}

// A single DNS label. The database has the same check (20261208010000_appfolio_credentials.sql).
const SUBDOMAIN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
export const isSubdomain = (v: string): boolean => SUBDOMAIN.test(v);

const isToken = (v: string) => v.length > 0 && v.length <= 500 && !/[\x00-\x1f\x7f]/.test(v);

/** Trimmed and checked, or null. A client id cannot hold ":", which ends the user name in Basic authentication. */
export function parseCredentials(subdomain: unknown, clientId: unknown, clientSecret: unknown): AppFolioCredentials | null {
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const c = { subdomain: text(subdomain).toLowerCase(), clientId: text(clientId), clientSecret: text(clientSecret) };
  return isSubdomain(c.subdomain) && isToken(c.clientId) && !c.clientId.includes(":") && isToken(c.clientSecret) ? c : null;
}

export const envCredentials = (env: Record<string, string | undefined>) =>
  parseCredentials(env.APPFOLIO_DATABASE_SUBDOMAIN, env.APPFOLIO_CLIENT_ID, env.APPFOLIO_CLIENT_SECRET);

/** The only place credentials are sent. */
export function appfolioOrigin(subdomain: string): string {
  if (!isSubdomain(subdomain)) throw new Error("invalid AppFolio subdomain");
  return `https://${subdomain}.appfolio.com`;
}

/**
 * A report's next_page_url, usually a path, is followed with the same credentials, so it must stay on the same account.
 */
export function nextPageUrl(next: string, subdomain: string): string {
  const origin = appfolioOrigin(subdomain);
  const url = new URL(next, origin);
  if (url.origin !== origin) throw new Error("next_page_url points outside this AppFolio account");
  return url.href;
}

// ---- which credentials -------------------------------------------------------------------------

/** Anything with pg's query method, signed in as the database owner. */
export interface Db {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

export interface ChosenCredentials {
  orgId: string;
  slug: string;
  source: "database" | "environment";
  credentials: AppFolioCredentials;
}

/**
 * The credentials of the organization named by --org (or the only one). Those in the environment belong to one customer,
 * so they are used only while there is one organization and it has none saved: with a second one, they could import one
 * customer's data into another's organization.
 */
export async function loadCredentials(db: Db, wanted: string | undefined, env: Record<string, string | undefined>): Promise<ChosenCredentials> {
  const orgs: { id: string; slug: string }[] = (await db.query("select id, slug from app.orgs order by slug")).rows;
  const org = wanted ? orgs.find((o) => o.slug === wanted) : orgs.length === 1 ? orgs[0] : undefined;
  if (!org) throw new Error(`Pass --org <slug>: ${orgs.map((o) => o.slug).join(", ")}`);
  const chosen = { orgId: org.id, slug: org.slug };
  const how = `Save them at /settings/appfolio, or run: node --env-file=.env.prod --env-file=.env.local scripts/org.ts set-appfolio ${org.slug}`;

  const { rows } = await db.query(
    "select c.subdomain, s.decrypted_secret from app.appfolio_credentials c left join vault.decrypted_secrets s on s.id = c.secret_id where c.org_id = $1",
    [org.id],
  ).catch((e: Error) => {
    if (!e.message.includes("invalid ciphertext")) throw e;
    throw new Error("Vault cannot decrypt the saved credentials: Supabase was started with a different key. Restart it from a checkout whose .env.local has your SUPABASE_DB_ROOT_KEY.");
  });
  if (rows.length) {
    const stored = fromSecret(rows[0].subdomain, rows[0].decrypted_secret);
    if (!stored) throw new Error(`The saved AppFolio credentials of ${org.slug} cannot be read. ${how}`);
    return { ...chosen, source: "database", credentials: stored };
  }
  if (orgs.length !== 1) {
    throw new Error(`${org.slug} has no saved AppFolio credentials, and those in the environment are not used while there are several organizations. ${how}`);
  }
  const fallback = envCredentials(env);
  if (!fallback) throw new Error(`No AppFolio credentials: none saved, and the environment variables are missing or invalid (see .env.example). ${how}`);
  return { ...chosen, source: "environment", credentials: fallback };
}

function fromSecret(subdomain: unknown, secret: unknown): AppFolioCredentials | null {
  if (typeof secret !== "string") return null;
  try {
    const { client_id, client_secret } = JSON.parse(secret);
    return parseCredentials(subdomain, client_id, client_secret);
  } catch {
    return null; // a JSON error message quotes its input, so it goes no further
  }
}

/** Save as the owner, through the same function the app uses. */
export async function saveCredentials(db: Db, orgId: string, c: AppFolioCredentials): Promise<void> {
  await db.query("select set_config('app.org_id', $1, false)", [orgId]);
  await db.query("select app.set_appfolio_credentials($1, $2, $3)", [c.subdomain, c.clientId, c.clientSecret]);
}
