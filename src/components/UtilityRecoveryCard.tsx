import { Card, DataTable } from "@/components/ui";
import { fmt } from "@/lib/format";
import type { UtilityRow } from "@/lib/metrics/utility-recovery";

const usd = (v: number) => fmt(v, "usd");
const pct = (v: number | null) => fmt(v, "pct0");

/** The recovery figure of a list that ends in its total row. */
export const totalRow = (rows: UtilityRow[]) => rows[rows.length - 1];

/**
 * Water and sewer cost against what was billed back to tenants, by month and by building, with the range total.
 * Cost arrives in bills every other month or so, so read the range total, not one month.
 */
export function UtilityRecoveryCard({ byMonth, byProperty, periodLabel }: { byMonth: UtilityRow[]; byProperty: UtilityRow[]; periodLabel: string }) {
  const columns = (first: string) => [
    { key: "label", label: first }, { key: "cost", label: "Cost", numeric: true, format: usd }, { key: "recovered", label: "Recovered", numeric: true, format: usd },
    { key: "pct", label: "Recovery", numeric: true, format: pct }];
  const t = totalRow(byMonth);
  return (
    <Card id="utility-recovery" title="Utility recovery" desc={`Water and sewer cost against what was billed back to tenants, ${periodLabel}. Bills land every other month or so, so read the total for the range rather than one month.`}>
      {byMonth.length === 1
        ? <p className="desc">No water or sewer cost or back-billing in this period.</p>
        : (
          <>
            <p className="desc"><b>{pct(t.pct)}</b> recovered: {usd(t.recovered)} of {usd(t.cost)}.</p>
            <DataTable plain rows={byMonth} rowId={(r) => String(r.key)} columns={columns("Month")} />
            <DataTable rows={byProperty} rowId={(r) => String(r.key)} columns={columns("Building")} />
          </>
        )}
    </Card>
  );
}
