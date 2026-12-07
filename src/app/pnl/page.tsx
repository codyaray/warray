import Link from "next/link";
import { Chart } from "@/components/Chart";
import { FixedCostsCard } from "@/components/FixedCosts";
import { Pivot } from "@/components/Pivot";
import { Breadcrumb, Callout, Card, DataTable, Tile } from "@/components/ui";
import { BENCH } from "@/lib/benchmarks";
import { fmt, pct } from "@/lib/format";
import { fixedCosts, drivers, groupAccounts, groupEntries, groupPivot, groupVendors, summariseEntries, groupBills, groupTrend, GROUP_KEYS, GROUP_LABELS, opexByGroup, opexByJobType, opexTrend, pnlEntities, pnlSummary, type PnlLine } from "@/lib/metrics/pnl";
import { PERIOD_CHOICES, type Period } from "@/lib/period";
import { getPeriod } from "@/lib/period-server";
import { jobTypeLabel } from "@/lib/job-types";
import { costTypeHref, foldSeries, parseView } from "@/lib/pnl-view";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

type SP = { e?: string; g?: string; period?: string; a?: string; pivot?: string; view?: string };

const usd = (v: number) => fmt(v, "usd");
const sum = (lines: PnlLine[], pred: (l: PnlLine) => boolean) => lines.filter(pred).reduce((s, l) => s + l.amount, 0);

export default async function PnlPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const period = await getPeriod(sp.period);
  const scope = await getScope(sp.e);
  const group = sp.g && GROUP_LABELS[sp.g] ? sp.g : null;
  const isEntity = !!sp.e && !scope.isAll; // a drill-down onto one portfolio or property
  const view = parseView(sp.view);
  const byCost = view === "cost";
  const q = (over: Partial<SP & { trace: string }>) => {
    const next = { e: sp.e, g: sp.g, period: sp.period, a: sp.a, pivot: sp.pivot, view: sp.view, ...over };
    const s = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
    return `/pnl${s ? `?${s}` : ""}`;
  };

  const [{ lines, units }, ents, trend, fixed] = await Promise.all([pnlSummary(scope.ids, period), pnlEntities(scope.ids, period), opexTrend(scope.ids, view), fixedCosts(scope.ids, period)]);
  const revenue = sum(lines, (l) => l.account_class === "rent_income" || l.account_class === "other_income");
  const opex = sum(lines, (l) => l.account_class === "operating_expense");
  const noi = revenue - opex;
  const interest = sum(lines, (l) => l.account_class === "debt_interest");
  const principal = sum(lines, (l) => l.account_class === "debt_principal");
  const dist = sum(lines, (l) => l.account_class === "owner_distribution");
  const ratio = pct(opex, revenue);
  const perUnit = (v: number) => (units ? v / units : 0);
  const crumbs = [{ label: "P&L", href: isEntity || group ? q({ e: undefined, g: undefined }) : undefined }];
  if (isEntity) crumbs.push({ label: scope.label, href: group ? q({ g: undefined }) : undefined });
  if (group) crumbs.push({ label: GROUP_LABELS[group], href: undefined });
  const crumbItems = crumbs.map((c, i) => (i === crumbs.length - 1 ? { label: c.label } : c));

  // Peers: every other property, when looking at one entity.
  const entityIds = scope.ids;
  const drv = isEntity && entityIds ? await drivers(entityIds, period, view) : null;
  const entRatio = drv ? pct(sum(lines, (l) => l.account_class === "operating_expense"), sum(lines, (l) => l.account_class === "rent_income" || l.account_class === "other_income")) : null;
  const peerRatio = drv ? pct(drv.drivers.reduce((s, d) => s + d.peer, 0), drv.peerRevenue) : null;

  const periodChips = (
    <div className="periods">
      {PERIOD_CHOICES.map((c) => <Link key={c.id} href={q({ period: c.id })} aria-current={period.id === c.id}>{c.label}</Link>)}
      {period.id.startsWith("m:") && <Link href={q({ period: period.id })} aria-current>{period.label}</Link>}
    </div>
  );

  // ---------- Level 2: one expense group
  if (group) {
    const ids = scope.ids ?? entityIdsAll(ents.properties); // no building chosen: all of them
    const [pivotRows, vendorRows, entryRows] = await Promise.all([groupPivot(scope.ids, group, period), groupVendors(scope.ids, group, period, sp.a ?? null), groupEntries(scope.ids, group, period, sp.a ?? null)]);
    const entries = summariseEntries(entryRows);
    const propId = new Map(pivotRows.map((r) => [r.property_name, r.property_id]));
    const byProp = sp.pivot === "property";
    const accounts = await groupAccounts(ids, group, period);
    const trendRows = await groupTrend(ids, group);
    const bills = isEntity && scope.ids ? await groupBills(scope.ids, group, period) : await groupBills(entityIdsAll(ents.properties), group, period);
    const eu = ents.properties.reduce((s, r) => s + r.units, 0) || 1;
    const pu = drv ? drv.peerUnits || 1 : 1;
    const yr = 12 / period.months;
    const accRows = accounts.map((a) => {
      const entPU = (a.ent_amt / (drv ? drv.entUnits : eu)) * yr;
      const peerPU = drv ? (a.peer_amt / pu) * yr : null;
      const gap = drv && peerPU !== null ? (entPU - peerPU) * drv.entUnits / yr : null;
      return { account_name: a.account_name, amount: a.ent_amt, per_unit: entPU, peer_per_unit: peerPU, gap };
    }).filter((r) => r.amount !== 0 || (r.peer_per_unit ?? 0) !== 0);
    const total = accRows.reduce((s, r) => s + r.amount, 0);
    const totalGap = accRows.reduce((s, r) => s + (r.gap ?? 0), 0);
    return (
      <>
        <Breadcrumb items={crumbItems} />
        <div className="page-head"><h1>{GROUP_LABELS[group]}{isEntity ? ` · ${scope.label}` : ""}</h1></div>
        <p className="sub">{period.label}. {isEntity ? "This property or portfolio against the other Warray properties, per unit per year." : "Across the selected properties."}</p>
        {periodChips}
        <div className="tiles">
          <Tile href="#pivot-total" label={`${GROUP_LABELS[group]}, ${period.label}`} value={usd(total)} note={`${usd((total / (drv ? drv.entUnits : eu)) * yr)} per unit per year`} />
          {drv && <Tile href="#accounts-total" label="Above (+) or below (−) the other properties" value={`${totalGap >= 0 ? "+" : "−"}${usd(Math.abs(totalGap))}`} status={totalGap > 2000 ? "serious" : totalGap < -2000 ? "good" : undefined}
            note="At their per-unit spend in this category, over the period" />}
        </div>
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title={drv ? "Actual vs the other properties' rate" : "Spend by month"} desc={drv ? "Dashed reference is what this would cost at the other properties' per-unit spend. Click a month to see that month's P&L." : "Click a month to see that month's P&L."}>
            <Chart data={drv ? trendRows : trendRows.map((r) => ({ month: r.month, actual: r.actual }))} x="month" fmt="usd"
              series={drv ? [{ key: "actual", label: "This entity", kind: "bar" }, { key: "at_peer_rate", label: "At the other properties' rate", kind: "line", color: 1 }] : [{ key: "actual", label: "Spend", kind: "bar" }]}
              drill={`${q({ period: undefined, g: undefined }).split("?")[0]}?${new URLSearchParams({ ...(sp.e ? { e: sp.e } : {}), period: "m:{x}" }).toString().replace("%7Bx%7D", "{x}")}`} />
          </Card>
          <Card title={`${GROUP_LABELS[group]}: accounts × buildings`} desc="Every dollar in the category, by account and by building, shaded by size. Click a dollar amount to see exactly what makes it up, a building to compare it with the others, or an account to see it across buildings.">
            <div className="seg no-print"><Link href={q({ pivot: undefined })} aria-current={!byProp}>Accounts down, buildings across</Link><Link href={q({ pivot: "property" })} aria-current={byProp}>Buildings down, accounts across</Link></div>
            <Pivot totalId="pivot-total" rowHeader={byProp ? "Building" : "Account"}
              cells={pivotRows.map((r) => (byProp ? { row: r.property_name, col: r.account_name, value: r.amount } : { row: r.account_name, col: r.property_name, value: r.amount }))}
              rowLink={(r) => (byProp ? q({ e: `p:${propId.get(r)}`, a: undefined }) : q({ a: r }))} colLink={(c) => (byProp ? q({ a: c }) : q({ e: `p:${propId.get(c)}`, a: undefined }))}
              cellLink={(r, c) => { const acct = byProp ? c : r; const bld = byProp ? r : c; return q({ e: `p:${propId.get(bld)}`, a: acct }); }} />
          </Card>
          <Card id="makeup" title={`What makes up ${sp.a ?? GROUP_LABELS[group]}${isEntity ? ` at ${scope.label}` : ""}: ${usd(entries.bySource.reduce((t, r) => t + r.amount, 0))}`} desc="How the dollars were booked in the ledger. Journal entries are internal allocations and reimbursements (for example Forte credit-card charges moved to a building), so they have no vendor.">
            {sp.a && <p className="desc"><Link href={q({ a: undefined })} className="row-link">← all accounts in this category</Link></p>}
            <DataTable rows={entries.bySource.map((r) => ({ ...r, share: pct(r.amount, entries.bySource.reduce((t, x) => t + x.amount, 0)) }))}
              columns={[{ key: "source", label: "How it was booked" }, { key: "lines", label: "Lines", numeric: true }, { key: "amount", label: "Amount", numeric: true, format: usd }, { key: "share", label: "Share", numeric: true, format: (v: number | null) => fmt(v, "pct0") }]} />
          </Card>
          <Card id="what" title="What the entries say" desc="Ledger lines grouped by their description, biggest first. Repeats of the same wording are added together.">
            <DataTable rows={entries.byText} columns={[{ key: "text", label: "Description" }, { key: "lines", label: "Lines", numeric: true }, { key: "amount", label: "Amount", numeric: true, format: usd }, { key: "first", label: "From" }, { key: "last", label: "To" }]} />
          </Card>
          <Card id="biggest" title="Largest single lines">
            <DataTable rows={entries.biggest.map((r) => ({ ...r, who: r.party_name ?? "Journal entry", what: r.description ?? r.remarks ?? "" }))}
              columns={[{ key: "post_date", label: "Date" }, { key: "who", label: "Paid to" }, { key: "what", label: "Description" }, { key: "property_name", label: "Building" }, { key: "amount", label: "Amount", numeric: true, format: usd }]} />
          </Card>
          <Card id="vendors" title="Vendor bills only (a subset)" desc="Invoices from outside vendors in the period. This is usually much less than the category total: the rest is journal entries and payments with no bill.">
            <DataTable rows={Object.values(vendorRows.reduce<Record<string, { payee_name: string; bills: number; amount: number; buildings: string[] }>>((acc, r) => {
              const v = acc[r.payee_name] ?? { payee_name: r.payee_name, bills: 0, amount: 0, buildings: [] };
              v.bills += r.bills; v.amount += r.amount; v.buildings.push(r.property_name); acc[r.payee_name] = v; return acc;
            }, {})).sort((a, b) => b.amount - a.amount).slice(0, 12).map((v) => ({ ...v, where: v.buildings.length > 3 ? `${v.buildings.length} buildings` : v.buildings.join(", ") }))}
              columns={[{ key: "payee_name", label: "Payee" }, { key: "bills", label: "Bills", numeric: true }, { key: "amount", label: "Amount", numeric: true, format: usd }, { key: "where", label: "Where" }]} />
          </Card>
          <Card id="accounts" title="Accounts" desc={drv ? "Which accounts make up the gap. Gap = (this per unit − others per unit) × this entity's units." : "Account totals for the period."}>
            <DataTable rowHref={(r) => (r.rowid ? null : q({ a: r.account_name as string }))} rows={[...accRows, { account_name: "Total", amount: total, per_unit: (total / (drv ? drv.entUnits : eu)) * yr, peer_per_unit: null, gap: drv ? totalGap : null, rowid: "accounts-total" }]} rowId={(r) => r.rowid as string | undefined} columns={[
              { key: "account_name", label: "Account" }, { key: "amount", label: "Amount", numeric: true, format: usd },
              { key: "per_unit", label: "$/unit/yr", numeric: true, format: usd },
              ...(drv ? [{ key: "peer_per_unit", label: "Others $/unit/yr", numeric: true, format: (v: number | null) => (v === null ? "" : usd(v)) }, { key: "gap", label: "Gap", numeric: true, format: (v: number | null) => (v === null ? "" : `${v >= 0 ? "+" : "−"}${usd(Math.abs(v))}`) }] : [])]} />
          </Card>
          <Card title="Largest bills in this category" desc="Vendor bill lines in the period, biggest first. Vendor and amount only.">
            <DataTable rows={bills} columns={[{ key: "bill_date", label: "Date" }, { key: "payee_name", label: "Payee" }, { key: "account_name", label: "Account" }, { key: "property_name", label: "Property" }, { key: "amount", label: "Amount", numeric: true, format: usd }]} />
          </Card>
          {!isEntity && (
            <Card title="By property" desc="Who spends what in this category. Click a property to compare it with the others.">
              <DataTable rows={await groupByProperty(group, period)} rowHref={(r) => q({ e: r.id as string })} columns={[
                { key: "name", label: "Property" }, { key: "amount", label: "Amount", numeric: true, format: usd },
                { key: "per_unit", label: "$/unit/yr", numeric: true, format: usd }, { key: "share", label: "% of revenue", numeric: true, format: (v: number | null) => fmt(v, "pct") }]} />
            </Card>
          )}
        </div>
      </>
    );
  }

  // ---------- Level 0 and 1: the P&L, by portfolio and property, with the why
  const [groups, jobRows] = await Promise.all([opexByGroup(scope.ids, period, view), opexByJobType(scope.ids, period, view)]);
  const groupLabel = (g: string) => (byCost ? g : (GROUP_LABELS[g] ?? g));
  const typeHref = (type: string, job?: string) => costTypeHref(type, { period: period.id, e: sp.e, job });
  const groupHref = (g: string) => (byCost ? typeHref(g) : q({ g }));
  const trendWide = trend.map((r) => ({ ...r }));
  const trendChart = byCost
    ? foldSeries(trendWide, [...new Set(trendWide.flatMap((r) => Object.keys(r)))].filter((k) => !["month", "revenue", "opex", "opex_ratio"].includes(k)))
    : { rows: trendWide, series: GROUP_KEYS.map((k) => ({ key: k, label: GROUP_LABELS[k] })) };
  const monthDrill = `/pnl?${new URLSearchParams({ ...(sp.e ? { e: sp.e } : {}), ...(byCost ? { view } : {}), period: "m:{x}" }).toString().replace("%7Bx%7D", "{x}")}`;
  const expenseRows = byCost
    ? groups.map((g) => ({ id: `line-type-${g.grp}`, line: g.grp, amount: -g.amount, bold: false, href: typeHref(g.grp) }))
    : GROUP_KEYS.map((k) => ({ id: `line-grp-${k}`, line: GROUP_LABELS[k], amount: -sum(lines, (l) => l.grp === k), bold: false, href: q({ g: k }) }));
  const plRows = [
    { id: "line-rent", line: "Rent income", amount: sum(lines, (l) => l.account_class === "rent_income"), bold: false },
    { id: "line-other", line: "Other income", amount: sum(lines, (l) => l.account_class === "other_income"), bold: false },
    { id: "line-revenue", line: "Total revenue", amount: revenue, bold: true },
    ...expenseRows,
    { id: "line-opex", line: "Total operating expenses", amount: -opex, bold: true },
    { id: "line-noi", line: "Net operating income (NOI)", amount: noi, bold: true },
    { id: "line-interest", line: "Mortgage interest", amount: -interest, bold: false },
    { id: "line-principal", line: "Mortgage principal", amount: -principal, bold: false },
    { id: "line-debt", line: "Total debt service", amount: -(interest + principal), bold: true },
    { id: "line-cfads", line: "Cash flow after debt service", amount: noi - interest - principal, bold: true },
    { id: "line-distributions", line: "Owner distributions", amount: -dist, bold: false },
    { id: "line-cfdist", line: "Cash flow after distributions", amount: noi - interest - principal - dist, bold: true },
  ].filter((r) => r.amount !== 0 || r.bold).map((r) => ({ ...r, per_unit: perUnit(r.amount), share: pct(Math.abs(r.amount), revenue) }));

  const withRatios = (rows: typeof ents.properties) => rows.map((r) => ({
    ...r, ratio: pct(r.opex, r.revenue), noi: r.revenue - r.opex, margin: pct(r.revenue - r.opex, r.revenue), opex_unit: r.units ? (r.opex / r.units) * (12 / period.months) : 0,
    vs: ratio !== null && pct(r.opex, r.revenue) !== null ? (pct(r.opex, r.revenue) as number) - ratio : null,
  })).sort((a, b) => (b.ratio ?? 0) - (a.ratio ?? 0));
  const withTotal = (rows: ReturnType<typeof withRatios>, id: string) => {
    const t = rows.reduce((a, r) => ({ units: a.units + r.units, revenue: a.revenue + r.revenue, opex: a.opex + r.opex }), { units: 0, revenue: 0, opex: 0 });
    const r = pct(t.opex, t.revenue);
    return [...rows, { id: "total", name: "All selected", parent: null, units: t.units, revenue: t.revenue, opex: t.opex, ratio: r, noi: t.revenue - t.opex, margin: pct(t.revenue - t.opex, t.revenue),
      opex_unit: t.units ? (t.opex / t.units) * (12 / period.months) : 0, vs: null, rowid: id }];
  };
  const entityCols = [
    { key: "name", label: "Name" }, { key: "units", label: "Units", numeric: true },
    { key: "revenue", label: "Revenue", numeric: true, format: usd }, { key: "opex", label: "Opex", numeric: true, format: usd },
    { key: "ratio", label: "Opex % of revenue", numeric: true, format: (v: number | null) => fmt(v, "pct") },
    { key: "vs", label: "vs total (pts)", numeric: true, format: (v: number | null) => (v === null ? "" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`) },
    { key: "noi", label: "NOI", numeric: true, format: usd }, { key: "opex_unit", label: "Opex $/unit/yr", numeric: true, format: usd },
  ];

  return (
    <>
      <Breadcrumb items={crumbItems} />
      <div className="page-head"><h1>Profit & loss{isEntity ? ` · ${scope.label}` : ""}</h1></div>
      <p className="sub">{period.label}. Cash basis, as AppFolio books it. Click any line, row or month to go one level deeper.</p>
      {periodChips}
      <div className="seg no-print" role="group" aria-label="Group expenses by">
        <Link href={q({ view: undefined })} aria-current={!byCost}>AppFolio categories</Link>
        <Link href={q({ view: "cost" })} aria-current={byCost}>Cost types</Link>
      </div>

      <div className="tiles">
        <Tile href={`${q({ trace: "revenue", view: undefined })}#line-revenue`} label="Revenue" value={usd(revenue)} note={`${usd(perUnit(revenue) * (12 / period.months))} per unit per year · ${units} units`} />
        <Tile href={`${q({ trace: "opex", view: undefined })}#line-opex`} label="Operating expenses" value={usd(opex)} note={`${usd(perUnit(opex) * (12 / period.months))} per unit per year`} bench="opexPerUnit" />
        <Tile href={`${q({ trace: "opexRatio", view: undefined })}#line-opex`} label="Operating expenses ÷ revenue" value={fmt(ratio, "pct")} status={ratio === null ? undefined : ratio > 70 ? "serious" : ratio > 55 ? "warning" : "good"}
          note={peerRatio !== null ? `Other properties: ${fmt(peerRatio, "pct")}` : "Scroll down: which properties pull this up"} bench="opexRatio" />
        <Tile href={`${q({ trace: "noi", view: undefined })}#line-noi`} label="NOI" value={usd(noi)} note={`Margin ${fmt(pct(noi, revenue), "pct")}`} bench="noiMargin" />
        <Tile href={`${q({ trace: "cfdist", view: undefined })}#line-cfdist`} label="Cash flow after distributions" value={usd(noi - interest - principal - dist)} note={`After ${usd(interest + principal)} debt service and ${usd(dist)} distributions`} />
      </div>

      <div className="cards" style={{ marginTop: 8 }}><FixedCostsCard rows={fixed.rows} lastTax={fixed.lastTax} periodLabel={period.label} units={units} /></div>

      {drv && (
        <div className="cards" style={{ marginTop: 8 }}>
          <Card title="Why: this entity against the other properties" desc={`Opex per unit per year by ${byCost ? "cost type" : "category"}, and the dollars above or below the other properties' rate (gap = (this − others per unit) × this entity's ${drv.entUnits} units). Click a ${byCost ? "cost type" : "category"}.`}>
            <DataTable
              rows={drv.drivers.map((d) => {
                const yr = 12 / period.months;
                const ent = (d.ent / d.entUnits) * yr, peer = (d.peer / d.peerUnits) * yr;
                return { grp: d.grp, label: groupLabel(d.grp), ent, peer, gap: (ent - peer) * d.entUnits / yr, amount: d.ent };
              }).sort((a, b) => b.gap - a.gap)}
              rowHref={(r) => groupHref(r.grp as string)}
              columns={[
                { key: "label", label: byCost ? "Cost type" : "Category" }, { key: "amount", label: "Spend", numeric: true, format: usd }, { key: "ent", label: "This $/unit/yr", numeric: true, format: usd },
                { key: "peer", label: "Others $/unit/yr", numeric: true, format: usd }, { key: "gap", label: "Gap", numeric: true, format: (v: number) => `${v >= 0 ? "+" : "−"}${usd(Math.abs(v))}` }]} />
          </Card>
          <Card title="Opex ratio vs the other properties">
            <DataTable plain rows={[{ a: scope.label, r: entRatio }, { a: "Other properties", r: peerRatio }]} columns={[{ key: "a", label: "" }, { key: "r", label: "Opex % of revenue", numeric: true, format: (v: number | null) => fmt(v, "pct") }]} />
          </Card>
        </div>
      )}

      <div className="cards" style={{ marginTop: 8 }}>
        <Card id="pnl-lines" title="Profit & loss" desc={byCost ? "Operating expenses by what each cost was for. Click a line for its buildings, accounts, vendors and jobs." : "Click an expense line to see its accounts, bills and per-property split."}>
          <DataTable plain rows={plRows} rowId={(r) => r.id as string} rowHref={(r) => ("href" in r ? (r.href as string) : null)} columns={[
            { key: "line", label: "Line" }, { key: "amount", label: "Amount", numeric: true, format: usd },
            { key: "per_unit", label: "$/unit", numeric: true, format: usd }, { key: "share", label: "% of revenue", numeric: true, format: (v: number | null) => fmt(v, "pct") }]} />
        </Card>
        <Card id="by-job-type" title={`Operating expenses by ${byCost ? "cost type" : "category"} and job type`} desc={`The job each payment was for: a work order, unit turn or cluster of bills from Jobs. "No job" is everything else, including journal entries and card charges, which have no bill.${byCost ? " Click an amount for its lines." : ""}`}>
          <Pivot rowHeader={byCost ? "Cost type" : "Category"}
            cells={jobRows.map((r) => ({ row: groupLabel(r.grp), col: jobTypeLabel(r.job_type), value: r.amount }))}
            rowLink={(row) => { const g = jobRows.find((r) => groupLabel(r.grp) === row)?.grp; return g ? groupHref(g) : null; }}
            cellLink={byCost ? (row, col) => typeHref(row, jobRows.find((r) => jobTypeLabel(r.job_type) === col)?.job_type) : undefined} />
        </Card>
        <Card title={`Operating expenses by ${byCost ? "cost type" : "category"}, by month`} desc="Click a month to see that month's P&L." bench="opexRatio">
          <Chart data={trendChart.rows} x="month" fmt="usd" stacked drill={monthDrill} series={trendChart.series} />
        </Card>
        <Card title="Operating expense ratio by month" desc="Operating expenses ÷ revenue. Spikes are usually one-off categories: click a month, then a category." bench="opexRatio">
          <Chart data={trendWide} x="month" fmt="pct" series={[{ key: "opex_ratio", label: "Opex % of revenue", kind: "line" }]} refLines={[{ y: BENCH.opexRatio.line, label: "US ~44%" }]}
            drill={monthDrill} />
        </Card>
      </div>

      {(!isEntity || ents.properties.length > 1) && (
        <div className="cards" style={{ marginTop: 8 }}>
          {!isEntity && ents.portfolios.length > 1 && (
            <Card title="By portfolio" desc="Owner entities within the group. Highest expense ratio first; click one.">
              <DataTable rows={withRatios(ents.portfolios)} rowHref={(r) => q({ e: r.id as string })} columns={entityCols} />
            </Card>
          )}
          <Card id="by-property" title="By property" desc="Highest expense ratio first. If one property sits far above the rest it is dragging the total up: click it.">
            <DataTable rows={withTotal(withRatios(ents.properties), "row-total")} rowId={(r) => r.rowid as string | undefined} rowHref={(r) => (r.id === "total" ? null : q({ e: r.id as string }))} columns={entityCols} />
          </Card>
        </div>
      )}
      <Callout><b>Method.</b> Expense categories group AppFolio&apos;s operating-expense accounts; cost types regroup the same lines by the <Link href="/costs/rules">cost-type rules</Link>, so revenue, NOI and cash flow match in both views. The Costs by type page can show more for a type, because it also counts debt, escrow and distribution lines. &quot;Other properties&quot; means every Warray property outside the one you are looking at. Gaps use per-unit spend, so a larger building is not penalised for size. Costs that may be capital (the 2025 unit renovations) are left in operating expense as AppFolio books them.</Callout>
    </>
  );
}

function entityIdsAll(props: { id: string }[]): number[] {
  return props.map((p) => Number(p.id.slice(2)));
}

async function groupByProperty(group: string, period: Period) {
  const { query } = await import("@/lib/db");
  const rows = await query<{ id: string; name: string; amount: number; units: number; revenue: number }>(`
    select 'p:' || pr.property_id as id, pr.property_name as name, pr.unit_count units,
      coalesce(sum(m.amount) filter (where m.account_class = 'operating_expense' and m.expense_group = $1), 0) amount,
      coalesce(sum(m.amount) filter (where m.account_class in ('rent_income','other_income')), 0) revenue
    from silver.properties pr left join gold.pnl_monthly m on m.property_id = pr.property_id and m.month >= $2::date and m.month < $3::date
    group by 1, 2, 3 order by 4 desc`, [group, period.from, period.to]);
  return rows.map((r) => ({ id: r.id, name: r.name, amount: r.amount, per_unit: (r.amount / r.units) * (12 / period.months), share: r.revenue ? (100 * r.amount) / r.revenue : null }));
}
