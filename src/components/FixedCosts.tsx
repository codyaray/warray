import Link from "next/link";
import { Card, DataTable } from "@/components/ui";
import { fmt, monthLabel, pct } from "@/lib/format";
import type { FixedCostRow } from "@/lib/metrics/pnl";

const usd = (v: number) => fmt(v, "usd");

/** The three biggest fixed costs, called out together: property tax, insurance, mortgage payments. */
export function FixedCostsCard({ rows, lastTax, periodLabel, units }: { rows: FixedCostRow[]; lastTax: string | null; periodLabel: string; units: number }) {
  const t = rows.reduce((a, r) => ({ tax: a.tax + r.tax, ins: a.ins + r.insurance, int: a.int + r.interest, pri: a.pri + r.principal, rev: a.rev + r.revenue }), { tax: 0, ins: 0, int: 0, pri: 0, rev: 0 });
  const mort = t.int + t.pri;
  const all = t.tax + t.ins + mort;
  const staleTax = lastTax !== null && new Date(lastTax) < new Date(Date.now() - 200 * 86400000);
  const parts = [
    { label: "Property tax", v: t.tax, href: "/pnl?g=insurance_and_taxes" },
    { label: "Insurance", v: t.ins, href: "/pnl?g=insurance_and_taxes" },
    { label: "Mortgage interest + principal", v: mort, href: "/cash-flow" },
  ];
  return (
    <Card title="The big three: property tax, insurance and mortgage" desc={`${periodLabel}. Together ${usd(all)}, or ${fmt(pct(all, t.rev), "pct")} of revenue and ${usd(units ? all / units : 0)} per unit. Mortgage is booked on the building that holds the loan, so building rows overstate it where one loan covers several buildings; read it by owner entity on the Portfolio page.`}>
      <div className="tiles" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", marginBottom: 8 }}>
        {parts.map((p) => (
          <Link key={p.label} href={p.href} className="tile tile-link" style={{ minHeight: 70 }}>
            <div className="label">{p.label}</div>
            <div className="value" style={{ fontSize: 20 }}>{usd(p.v)}</div>
            <div className="note">{fmt(pct(p.v, t.rev), "pct")} of revenue · {usd(units ? p.v / units : 0)}/unit</div>
          </Link>
        ))}
      </div>
      {staleTax && <p className="desc"><b style={{ color: "var(--status-serious)" }}>▲ Property tax last posted {monthLabel(lastTax!.slice(0, 7))}.</b> Nothing since may mean 2026 bills are unpaid or paid from escrow; until it is posted, NOI is overstated by roughly a year of tax.</p>}
      <DataTable rows={rows.map((r) => ({ ...r, mortgage: r.interest + r.principal, total: r.tax + r.insurance + r.interest + r.principal, share: pct(r.tax + r.insurance + r.interest + r.principal, r.revenue) }))} rowHref={(r) => `/pnl?e=p:${r.property_id}`} columns={[
        { key: "property_name", label: "Building" }, { key: "tax", label: "Tax", numeric: true, format: usd }, { key: "insurance", label: "Insurance", numeric: true, format: usd },
        { key: "mortgage", label: "Mortgage", numeric: true, format: usd }, { key: "total", label: "Total", numeric: true, format: usd }, { key: "share", label: "% of revenue", numeric: true, format: (v: number | null) => fmt(v, "pct") }]} />
    </Card>
  );
}
