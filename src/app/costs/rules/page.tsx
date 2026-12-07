import { requirePermission } from "@/lib/auth/session";
import { Breadcrumb, Callout, Card } from "@/components/ui";
import { costRules } from "@/lib/metrics/costs";
import { addRule, deleteRule } from "../actions";

export const dynamic = "force-dynamic";

const FIELDS: [string, string][] = [
  ["description", "Transaction description"], ["vendor", "Vendor or payee"], ["account_name", "Account name"],
  ["account_number", "Account number"], ["expense_group", "AppFolio group"], ["account_class", "Account class"],
];

export default async function RulesPage() {
  await requirePermission("cost_rules.write");
  const rules = await costRules();
  return (
    <>
      <Breadcrumb items={[{ label: "Costs by type", href: "/costs" }, { label: "Rules" }]} />
      <div className="page-head"><h1>Cost-type rules</h1></div>
      <p className="sub">The first rule that matches a line, lowest priority number first, gives it a cost type. A line no rule matches is Unclassified. Saving rebuilds the classified lines (a few seconds).</p>
      <div className="cards">
        <Card title="Add a rule" desc="The pattern is a case-insensitive regular expression, for example windows? or ^7">
          <form action={addRule} className="form-grid">
            <label className="field"><span>Look at</span>
              <select name="match_field" defaultValue="description">{FIELDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label className="field"><span>Pattern</span><input name="pattern" placeholder="e.g. window|roof" required /></label>
            <label className="field"><span>Cost type</span><input name="cost_type" placeholder="e.g. Capital & improvements" required /></label>
            <label className="field"><span>Priority (lower wins)</span><input name="priority" type="number" defaultValue={50} /></label>
            <div><button type="submit" className="btn">Add and rebuild</button></div>
          </form>
        </Card>
        <Card title={`Rules (${rules.length})`} desc="Remove a rule to stop it matching.">
          <table>
            <thead><tr><th>Priority</th><th>Look at</th><th>Pattern</th><th>Cost type</th><th>Note</th><th /></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td>{r.priority}</td><td>{FIELDS.find(([v]) => v === r.match_field)?.[1] ?? r.match_field}</td><td><code>{r.pattern}</code></td><td>{r.cost_type}</td><td>{r.note ?? ""}</td>
                  <td><form action={deleteRule}><input type="hidden" name="id" value={r.id} /><button type="submit" className="row-link">Remove</button></form></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
      <Callout><b>Local only.</b> Rules are stored in the local database table <code>app.cost_type_rules</code>, never in the repository. There is no sign-in yet, so anyone who can open this page can change them.</Callout>
    </>
  );
}
