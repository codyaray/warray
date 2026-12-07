import Link from "next/link";
import type { ReactNode } from "react";
import { DataGrid, type GridRow } from "@/components/DataGrid";
import { BENCH, type BenchKey } from "@/lib/benchmarks";

export type Status = "good" | "warning" | "serious" | "critical";
const STATUS_LABEL: Record<Status, string> = { good: "On target", warning: "Watch", serious: "Off target", critical: "Critical" };
const STATUS_ICON: Record<Status, string> = { good: "✓", warning: "!", serious: "▲", critical: "✕" };

export function Tile(props: {
  label: string;
  value: string;
  note?: string;
  bench?: BenchKey | "none";
  /** Status always ships with an icon and a word, never colour alone. */
  status?: Status;
  /** Makes the whole tile a link to its detail. */
  href?: string;
}) {
  const b = props.bench && props.bench !== "none" ? BENCH[props.bench] : null;
  const body = (
    <>
      <div className="label">{props.label}</div>
      <div className="value">{props.value}</div>
      {props.status && (
        <span className="pill"><i className="dot" style={{ background: `var(--status-${props.status})` }} />{STATUS_ICON[props.status]} {STATUS_LABEL[props.status]}</span>
      )}
      {props.note && <div className="note">{props.note}</div>}
      {b && (
        <div className="bench" title={`${b.source}. Confidence: ${b.confidence}.${"note" in b ? ` ${b.note}` : ""}`}>
          Benchmark: {b.text} · {props.href ? b.confidence : <a href={b.url} target="_blank" rel="noreferrer">{b.confidence}</a>}
        </div>
      )}
    </>
  );
  return props.href ? <Link href={props.href} className="tile tile-link">{body}</Link> : <div className="tile">{body}</div>;
}

export function Card(props: { title: string; desc?: ReactNode; children: ReactNode; bench?: BenchKey; href?: string; hrefLabel?: string; id?: string }) {
  const b = props.bench ? BENCH[props.bench] : null;
  return (
    <section className="card" id={props.id}>
      <header><h2>{props.title}</h2>{props.href && <Link href={props.href} className="card-link">{props.hrefLabel ?? "Details"} →</Link>}</header>
      {props.desc && <p className="desc">{props.desc}</p>}
      {props.children}
      {b && <p className="desc" style={{ marginTop: 6 }}>Benchmark: {b.text} (<a href={b.url} target="_blank" rel="noreferrer">{b.source}</a>, {b.confidence} confidence)</p>}
    </section>
  );
}

export function Section({ children }: { children: ReactNode }) {
  return <div className="section">{children}</div>;
}

export function Callout({ children }: { children: ReactNode }) {
  return <div className="callout">{children}</div>;
}

export function DataTable(props: {
  /** `render` puts a control in the cell (use with `plain`, so no row is paged away from its form). */
  columns: { key: string; label: string; numeric?: boolean; format?: (v: never) => string; render?: (row: Record<string, unknown>) => ReactNode }[];
  rows: Record<string, unknown>[];
  /** Makes the first cell of each row a link. */
  rowHref?: (row: Record<string, unknown>) => string | null;
  /** An id on each row, so a link can land on it (and highlight it). */
  rowId?: (row: Record<string, unknown>) => string | undefined;
  /** Statement-style tables (a P&L) keep their order: no search, sorting or paging. */
  plain?: boolean;
  itemLabel?: string;
}) {
  // Rows with an id ending in "total" are totals: pinned to the bottom, outside search, sorting and paging.
  const rows: GridRow[] = props.rows.map((r) => {
    const id = props.rowId?.(r);
    const cells: GridRow["cells"] = {};
    for (const c of props.columns) {
      const v = r[c.key];
      cells[c.key] = { n: c.render?.(r), t: c.format ? c.format(v as never) : String(v ?? ""), s: typeof v === "number" || typeof v === "string" ? v : v === null || v === undefined ? null : v === true ? 1 : v === false ? 0 : String(v) };
    }
    return { id, href: props.rowHref?.(r) ?? null, pinned: !!id && /total$/.test(id), cells };
  });
  return <DataGrid columns={props.columns.map(({ key, label, numeric }) => ({ key, label, numeric }))} rows={rows} plain={props.plain} itemLabel={props.itemLabel} />;
}

/** Shown once per page: which scope the numbers are for, and what a missing benchmark means. */
export function ScopeNote({ label, isAll, note }: { label: string; isAll: boolean; note?: string }) {
  return (
    <p className="scope-note">
      Showing <b>{label}</b>{isAll ? "" : " only"}. Tiles with no benchmark line have no credible public source; compare them with your own history.{note ? ` ${note}` : ""}
    </p>
  );
}

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      {items.map((it, i) => (
        <span key={i}>{i > 0 && <span className="sep"> › </span>}{it.href ? <Link href={it.href}>{it.label}</Link> : <b>{it.label}</b>}</span>
      ))}
    </nav>
  );
}

export type WatchItem = { severity: "serious" | "warning"; text: string; href: string };

/** A short list of things worth a look, each linking to where to see why. */
export function WatchList({ items, title = "Worth a look" }: { items: WatchItem[]; title?: string }) {
  return (
    <section className="card">
      <header><h2>{title}</h2></header>
      {items.length === 0 ? <p className="desc">Nothing unusual in the data right now.</p> : (
        <ul className="watch">
          {items.map((w, i) => (
            <li key={i}>
              <span className="pill"><i className="dot" style={{ background: `var(--status-${w.severity})` }} />{w.severity === "serious" ? "▲" : "!"}</span>
              <Link href={w.href}>{w.text}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
