import { MissingAccounts } from "@/components/MissingAccounts";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Callout, ScopeNote, Section, Tile } from "@/components/ui";
import { can, homeFor } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { fmt } from "@/lib/format";
import { homeData } from "@/lib/metrics/home";
import { getPeriod } from "@/lib/period-server";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const ROLE_CARDS = [
  { href: "/dashboard/property-manager", title: "Property manager", q: "How effectively are we operating our properties?", what: "Occupancy, rent collected vs scheduled, delinquency, lease expirations, maintenance, unit turns." },
  { href: "/dashboard/asset-manager", title: "Asset manager", q: "How effectively are our investments performing?", what: "Rent collected vs gross potential rent, NOI, expense ratios, DSCR, budget variance, loans." },
  { href: "/dashboard/accountant", title: "Accountant", q: "Are the books right and the cash where it should be?", what: "Ledger integrity, cash, deposits, payables, receivables, distributions." },
  { href: "/dashboard/leasing-agent", title: "Leasing agent", q: "What do I need to lease, and how is the funnel doing?", what: "Vacancies, leads, applications, move-ins and move-outs, expirations." },
];

export default async function AdminHome() {
  const { roles } = await requireSession();
  if (!can(roles, "overview.read")) redirect(homeFor(roles));
  const scope = await getScope();
  const period = await getPeriod();
  const { facts: f, sync } = await homeData(scope.ids, period);
  const per = period.id === "t12" ? "last 12 closed months" : period.id === "t3" ? "last 3 months" : period.label;
  return (
    <>
      <div className="page-head"><h1>Admin: all roles</h1></div>
      <p className="sub">One place to see every role&apos;s home. Read-only from AppFolio, stored locally. Last successful sync: {sync.last_ok?.slice(0, 16) ?? "never"} · {fmt(sync.rows, "num")} source rows · {sync.failed} failed runs.</p>

      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <MissingAccounts needs={["interest", "principal"]} />
      <Section>At a glance</Section>
      <div className="tiles">
        <Tile href="/dashboard/property-manager/leases" label="Physical occupancy now" value={fmt((100 * f.occupied) / f.units, "pct")} note={`${f.occupied} of ${f.units} units`} bench="physicalOccupancy" />
        <Tile href="/pnl?trace=noi#line-noi" label={`NOI, ${per}`} value={fmt(f.noi_t12, "usd")} />
        <Tile href="/insights/maintenance" label="Open work orders" value={fmt(f.open_wo, "num")} />
        <Tile href="/dashboard/property-manager/rent" label="Tenant receivables" value={fmt(f.delinquent, "usd")} />
        <Tile href="/dashboard/accountant/payables" label="Unpaid bills" value={fmt(f.unpaid, "usd")} />
        <Tile href="/dashboard/leasing-agent/pipeline" label={`New leads, ${per}`} value={fmt(f.leads_p, "num")} />
      </div>

      <Section>Role dashboards</Section>
      <div className="cards">
        {ROLE_CARDS.map((r) => (
          <Link key={r.href} href={r.href} className="card" style={{ textDecoration: "none" }}>
            <h2>{r.title}</h2>
            <p className="desc" style={{ color: "var(--ink)", margin: "4px 0" }}>{r.q}</p>
            <p className="desc">{r.what}</p>
          </Link>
        ))}
      </div>
      <p className="more">How much data is behind this, and how far back it goes: <Link href="/data">data coverage</Link>.</p>
      <Callout><b>Roles.</b> Each role&apos;s pages and actions are limited to its permissions; use the role menu in the header to see the app as that role.</Callout>
    </>
  );
}
