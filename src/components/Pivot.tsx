import Link from "next/link";
import { fmt } from "@/lib/format";

export type PivotCell = { row: string; col: string; value: number };

/**
 * A pivot table: one measure laid out by two dimensions, with row and column totals and shading by size.
 * Rows and columns are ordered by their totals, biggest first. Row, column and cell labels can link to a deeper view.
 */
export function Pivot(props: {
  cells: PivotCell[];
  rowHeader: string;
  rowLink?: (row: string) => string | null;
  colLink?: (col: string) => string | null;
  cellLink?: (row: string, col: string) => string | null;
  /** id of the grand-total cell, so a link can land on it */
  totalId?: string;
}) {
  const rowTot = new Map<string, number>(), colTot = new Map<string, number>(), grid = new Map<string, number>();
  let max = 0, grand = 0;
  for (const c of props.cells) {
    rowTot.set(c.row, (rowTot.get(c.row) ?? 0) + c.value);
    colTot.set(c.col, (colTot.get(c.col) ?? 0) + c.value);
    grid.set(`${c.row}\u0000${c.col}`, (grid.get(`${c.row}\u0000${c.col}`) ?? 0) + c.value);
    grand += c.value;
  }
  for (const v of grid.values()) max = Math.max(max, Math.abs(v));
  const rows = [...rowTot.keys()].sort((a, b) => (rowTot.get(b) ?? 0) - (rowTot.get(a) ?? 0));
  const cols = [...colTot.keys()].sort((a, b) => (colTot.get(b) ?? 0) - (colTot.get(a) ?? 0));
  const usd = (v: number) => fmt(v, "usd");
  const shade = (v: number) => (max && v > 0 ? { background: `color-mix(in srgb, var(--s1) ${Math.round(8 + (62 * v) / max)}%, transparent)` } : undefined);
  return (
    <div className="scroll pivot-wrap">
      <table className="pivot">
        <thead>
          <tr>
            <th>{props.rowHeader}</th>
            {cols.map((c) => <th key={c} className="n">{props.colLink?.(c) ? <Link href={props.colLink(c)!} className="row-link">{c}</Link> : c}</th>)}
            <th className="n">Total</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <td>{props.rowLink?.(r) ? <Link href={props.rowLink(r)!} className="row-link">{r}</Link> : r}</td>
              {cols.map((c) => {
                const v = grid.get(`${r}\u0000${c}`) ?? 0;
                const href = v ? props.cellLink?.(r, c) : null;
                return <td key={c} className="n" style={shade(v)}>{v ? (href ? <Link href={href} className="row-link">{usd(v)}</Link> : usd(v)) : <span className="dim">·</span>}</td>;
              })}
              <td className="n tot">{usd(rowTot.get(r) ?? 0)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Total</td>
            {cols.map((c) => <td key={c} className="n tot">{usd(colTot.get(c) ?? 0)}</td>)}
            <td className="n tot" id={props.totalId}>{usd(grand)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
