import { MissingAccounts } from "@/components/MissingAccounts";
import { requirePermission } from "@/lib/auth/session";
import Link from "next/link";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { costSummary, unclassified } from "@/lib/metrics/costs";
import { getPeriod } from "@/lib/period-server";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");
const detail = (type: string) => `/costs/detail?type=${encodeURIComponent(type)}`;

export default async function CostsPage() {
  await requirePermission("financials.read");
  const scope = await getScope();
  const period = await getPeriod();
  const [rows, loose] = await Promise.all([costSummary(scope.ids, period), unclassified(scope.ids, period)]);
  const get = (...types: string[]) => rows.filter((r) => types.includes(r.cost_type));
  const sum = (rs: typeof rows) => rs.reduce((s, r) => s + r.total, 0);
  const tax = get("Property tax"), ins = get("Insurance"), mort = get("Mortgage interest", "Mortgage principal", "Mortgage escrow deposit"), util = get("Water", "Electricity", "Gas", "Garbage & recycling");
  const lost = rows.find((r) => r.cost_type === "Unclassified");
  return (
    <>
      <div className="page-head"><h1>Costs by type</h1></div>
      <p className="sub">What each cost was for, however it was paid. Property tax is one total whether it came out of escrow, operating cash or a journal entry. {period.label}.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <MissingAccounts needs={["operating_cash", "escrow", "card_payable", "interest", "principal", "expense_groups"]} />
      <div className="tiles" style={{ marginTop: 8 }}>
        <Tile href={detail("Property tax")} label="Property tax" value={usd(sum(tax))} note={tax[0] ? `${usd(tax[0].escrow)} through escrow, ${usd(tax[0].operating_cash)} from operating cash` : "None in this period"} />
        <Tile href={detail("Insurance")} label="Insurance" value={usd(sum(ins))} note={ins[0] ? `${usd(ins[0].operating_cash)} from operating cash, ${usd(ins[0].escrow)} through escrow` : "None in this period"} />
        <Tile href="/costs#cost-types" label="Mortgage payments" value={usd(sum(mort))} note="Interest, principal and the escrow share" />
        <Tile href="/costs#cost-types" label="Utilities" value={usd(sum(util))} note="Water, electricity, gas, garbage" />
        <Tile href="/costs/rules" label="Unclassified" value={usd(lost?.total ?? 0)} note={lost ? `${lost.lines} lines no rule matches` : "Every line matches a rule"} status={lost ? "warning" : "good"} />
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card id="cost-types" title="By cost type" desc="Click a type for its buildings, accounts, vendors and biggest lines. Columns show how it was paid; escrow means the lender paid it from the escrow account.">
          <DataTable rows={rows} rowHref={(r) => detail(String(r.cost_type))} columns={[
            { key: "cost_type", label: "Cost type" }, { key: "total", label: "Total", numeric: true, format: usd }, { key: "operating_cash", label: "Operating cash", numeric: true, format: usd },
            { key: "escrow", label: "Escrow", numeric: true, format: usd }, { key: "mgmt_card", label: "Management card", numeric: true, format: usd },
            { key: "journal", label: "Journal entry", numeric: true, format: usd }, { key: "lines", label: "Lines", numeric: true }]} />
        </Card>
        {loose.length > 0 && (
          <Card title="Largest unclassified lines" desc="No rule matches these. Add a rule on the rules page and they join a cost type.">
            <DataTable rows={loose} columns={[
              { key: "post_date", label: "Date" }, { key: "property_name", label: "Building", format: (v: string | null) => v ?? "" }, { key: "vendor", label: "Vendor", format: (v: string | null) => v ?? "" },
              { key: "description", label: "Description", format: (v: string | null) => v ?? "" }, { key: "account", label: "Account" }, { key: "amount", label: "Amount", numeric: true, format: usd }]} />
          </Card>
        )}
      </div>
      <Callout><b>Property tax and insurance can be understated.</b> When the lender pays tax or insurance from escrow and nobody books it, there is no cost line to count. The lender-escrow card on <Link href="/cash">Cash &amp; reserves</Link> shows where the escrow balance has grown without a release.</Callout>
    </>
  );
}
