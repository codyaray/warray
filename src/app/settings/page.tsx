import Link from "next/link";
import { Callout, Card } from "@/components/ui";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { query } from "@/lib/db";
import { addMember, removeMember, renameOrg } from "./actions";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ refused?: string }> }) {
  const { orgName } = await requirePermission("org.manage");
  const { refused } = await searchParams;
  const rows = await query<{ email: string; role: Role }>("select email, role from app.org_members()");
  const members = Map.groupBy(rows, (r) => r.email);
  return (
    <>
      <div className="page-head"><h1>Settings</h1></div>
      <p className="sub">The organization you are looking at, and who belongs to it. Each organization sees only its own data.</p>
      {refused === "last-admin" && <Callout><b>Not removed.</b> This is the only admin. Add another admin first.</Callout>}
      <div className="cards">
        <Card title="Organization">
          <form action={renameOrg} className="form-grid">
            <label className="field"><span>Name</span><input key={orgName} name="name" defaultValue={orgName} maxLength={120} required /></label>
            <div><button type="submit" className="btn">Save name</button></div>
          </form>
        </Card>
        <Card title="Add a member or a role" desc="One person can hold several roles. Adding an existing email gives it another role.">
          <form action={addMember} className="form-grid">
            <label className="field"><span>Email</span><input name="email" type="email" required /></label>
            <label className="field"><span>Role</span>
              <select name="role" defaultValue="property_manager">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></label>
            <div><button type="submit" className="btn">Add</button></div>
          </form>
        </Card>
        <Card title="Chart of accounts" desc="Which of your accounts is rent, cash, mortgage and so on, and how expenses are grouped.">
          <Link href="/settings/accounts" className="card-link">Account mapping →</Link>
        </Card>
        <Card title="AppFolio"><Link href="/settings/appfolio" className="card-link">Credentials →</Link></Card>
        <Card title={`Members (${members.size})`}>
          {members.size === 0 ? <p className="desc">Nobody has been added yet.</p> : (
            <table>
              <thead><tr><th>Email</th><th>Role</th><th /></tr></thead>
              <tbody>
                {[...members].flatMap(([email, held]) => held.map(({ role }, i) => (
                  <tr key={`${email} ${role}`}>
                    <td>{i === 0 ? email : ""}</td>
                    <td>{ROLE_LABELS[role]}</td>
                    <td>
                      <form action={removeMember}>
                        <input type="hidden" name="email" value={email} /><input type="hidden" name="role" value={role} />
                        <button type="submit" className="row-link" aria-label={`Remove ${ROLE_LABELS[role]} from ${email}`}>Remove</button>
                      </form>
                    </td>
                  </tr>
                )))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
      <Callout><b>No invitation email.</b> Adding someone lets them sign in with that address; tell them yourself. Removing them takes effect on their next page.</Callout>
    </>
  );
}
