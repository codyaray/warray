import Link from "next/link";
import { MissingAccounts } from "@/components/MissingAccounts";
import { Breadcrumb, Callout, Card, DataTable } from "@/components/ui";
import { ACCOUNT_ROLES, GROUP_LABELS, suggest, suggestionsFor, type AccountRole, type ChartAccount } from "@/lib/accounts";
import { requirePermission } from "@/lib/auth/session";
import { chartOfAccounts } from "@/lib/metrics/accounts";
import { acceptSuggestions, saveMapping } from "./actions";

export const dynamic = "force-dynamic";

// "capital_other" is only a refinement of cash movements, so nothing is missing without it.
const NEEDS = [...(Object.keys(ACCOUNT_ROLES) as AccountRole[]).filter((r) => r !== "capital_other"), "expense_groups" as const];

/** The default view: accounts that do something, and the ones that probably should. */
const relevant = (a: ChartAccount) => !!a.role || !!suggest(a).role || (a.appfolio_type === "Expense" && !a.expense_group);

export default async function AccountMappingPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requirePermission("org.manage");
  const { show = "key" } = await searchParams;
  const chart = await chartOfAccounts();
  const types = [...new Set(chart.map((a) => a.appfolio_type).filter((t): t is string => !!t))].sort();
  const views = [{ id: "key", label: "Roles and gaps" }, ...types.map((t) => ({ id: t, label: t })), { id: "all", label: "All accounts" }];
  const shown = chart.filter((a) => (show === "all" ? true : show === "key" ? relevant(a) : a.appfolio_type === show));
  const suggestions = suggestionsFor(chart);
  const account = (a: Record<string, unknown>) => a as ChartAccount;
  const label = (a: ChartAccount) => `${a.number} ${a.name ?? ""}`.trim();

  return (
    <>
      <Breadcrumb items={[{ label: "Settings", href: "/settings" }, { label: "Account mapping" }]} />
      <div className="page-head"><h1>Account mapping</h1></div>
      <p className="sub">Every AppFolio account numbers its chart its own way. Say which of yours is rent, cash, mortgage and so on, and which group each expense belongs to. Saving recalculates your figures.</p>
      <MissingAccounts needs={NEEDS} />
      {chart.length === 0 && <Callout><b>No chart of accounts yet.</b> It arrives with the first AppFolio import.</Callout>}
      <div className="cards">
        {suggestions.length > 0 && (
          <Card title={`Suggestions (${suggestions.length})`} desc="Guessed from each account's name and AppFolio type. Nothing is applied until you accept it; untick what is wrong.">
            <form action={acceptSuggestions}>
              <DataTable plain rows={suggestions} columns={[
                {
                  key: "number", label: "Accept", render: (r) => {
                    const a = account(r);
                    return <input type="checkbox" name="accept" value={a.number!} defaultChecked aria-label={`Accept the suggestion for ${label(a)}`} />;
                  },
                },
                { key: "name", label: "Account", render: (r) => label(account(r)) },
                { key: "appfolio_type", label: "AppFolio type" },
                {
                  key: "suggestion", label: "Suggested", format: (s: { role: AccountRole | null; group: string | null }) =>
                    [s.role && ACCOUNT_ROLES[s.role], s.group && `Expense group: ${GROUP_LABELS[s.group]}`].filter(Boolean).join(" · "),
                },
              ]} />
              <button type="submit" className="btn">Accept ticked suggestions</button>
            </form>
          </Card>
        )}
        <Card title="Accounts" desc="One role per account; several accounts can share a role. An expense account with no group counts as Other operating. Save before switching views.">
          <nav aria-label="Which accounts" style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 8 }}>
            {views.map((v) => v.id === show
              ? <b key={v.id} aria-current="page">{v.label}</b>
              : <Link key={v.id} href={`/settings/accounts?show=${encodeURIComponent(v.id)}`} className="card-link">{v.label}</Link>)}
          </nav>
          <form action={saveMapping} key={show}>
            <DataTable plain rows={shown} columns={[
              { key: "number", label: "Number" },
              { key: "name", label: "Account" },
              { key: "appfolio_type", label: "AppFolio type" },
              {
                key: "role", label: "Role", render: (r) => {
                  const a = account(r);
                  if (!a.number) return "No account number";
                  return (
                    <>
                      <input type="hidden" name="number" value={a.number} />
                      <select key={a.role ?? ""} name={`role:${a.number}`} defaultValue={a.role ?? ""} aria-label={`Role of ${label(a)}`}>
                        <option value="">None</option>
                        {Object.entries(ACCOUNT_ROLES).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                      </select>
                    </>
                  );
                },
              },
              {
                key: "expense_group", label: "Expense group", render: (r) => {
                  const a = account(r);
                  if (!a.number || a.appfolio_type !== "Expense") return "";
                  return (
                    <select key={a.expense_group ?? ""} name={`group:${a.number}`} defaultValue={a.expense_group ?? ""} aria-label={`Expense group of ${label(a)}`}>
                      <option value="">Not set</option>
                      {Object.entries(GROUP_LABELS).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                    </select>
                  );
                },
              },
            ]} />
            {shown.length > 0 && <button type="submit" className="btn">Save these accounts</button>}
          </form>
        </Card>
      </div>
    </>
  );
}
