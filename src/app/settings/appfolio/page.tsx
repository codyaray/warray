import Link from "next/link";
import { Callout, Card } from "@/components/ui";
import { requirePermission } from "@/lib/auth/session";
import { query } from "@/lib/db";
import { saveAppFolioCredentials } from "./actions";

export const dynamic = "force-dynamic";

export default async function AppFolioSettingsPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const { orgName } = await requirePermission("org.manage");
  const { result } = await searchParams;
  const [saved] = await query<{ subdomain: string; saved_on: string }>(
    "select subdomain, to_char(saved_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as saved_on from app.appfolio_credentials_status()",
  );
  return (
    <>
      <div className="page-head"><h1>AppFolio credentials</h1></div>
      <p className="sub">
        The Reports API client that imports use for {orgName}. REAM only reads from AppFolio. <Link href="/settings" className="row-link">Back to Settings</Link>
      </p>
      {result === "saved" && <Callout><b>Saved.</b> The next import uses these credentials.</Callout>}
      {result === "invalid" && (
        <Callout><b>Not saved.</b> Fill in all three fields. The subdomain is only the first part of your AppFolio address: lowercase letters, digits and hyphens.</Callout>
      )}
      <div className="cards">
        <Card
          title={saved ? "Replace credentials" : "Add credentials"}
          desc={saved
            ? <>Saved for <b>{saved.subdomain}.appfolio.com</b> on {saved.saved_on} UTC. The client id and secret cannot be shown again; to change anything, enter all three.</>
            : "None saved yet."}
        >
          <form key={saved?.saved_on} action={saveAppFolioCredentials} className="form-grid">
            <label className="field"><span>Subdomain</span>
              <input name="subdomain" defaultValue={saved?.subdomain} maxLength={63} autoComplete="off" spellCheck={false} required /></label>
            <label className="field"><span>Client id</span><input name="client_id" type="password" maxLength={500} autoComplete="new-password" required /></label>
            <label className="field"><span>Client secret</span><input name="client_secret" type="password" maxLength={500} autoComplete="new-password" required /></label>
            <div><button type="submit" className="btn">Save credentials</button></div>
          </form>
        </Card>
      </div>
    </>
  );
}
