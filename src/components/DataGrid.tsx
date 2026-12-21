"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { DataTablePager } from "@/components/DataTablePager";
import { DataTableSearch } from "@/components/DataTableSearch";
import { SortableTh } from "@/components/SortableTh";
import TableKeyboardNav from "@/components/TableKeyboardNav";
import { useDataTable } from "@/lib/hooks/useDataTable";
import type { SortValue } from "@/lib/hooks/useTableSort";

// REAM's standard table, built the way Hedgie Hub builds its tables (see Hub's BreakMembersTable): useDataTable for
// search, sorting and paging; SortableTh headers; DataTablePager; and TableKeyboardNav around it so j/k and the arrow
// keys move between rows, Enter opens a row's link, and [ and ] page. Rows arrive already formatted (text) with the raw
// value to sort by, so only data crosses from the server. Rows marked `pinned` (totals) stay at the bottom and are
// not searched, sorted or paged.
export interface GridColumn { key: string; label: string; numeric?: boolean }
export interface GridRow { id?: string; href?: string | null; pinned?: boolean; cells: Record<string, { t: string; s: SortValue; n?: ReactNode }> }

const SEARCH_FROM = 10; // show the search box once a table has more rows than this

export function DataGrid({ columns, rows, plain, itemLabel = "rows", searchLabel = "Search this table", label }: { columns: GridColumn[]; rows: GridRow[]; plain?: boolean; itemLabel?: string; searchLabel?: string; label?: string }) {
  const body = rows.filter((r) => !r.pinned);
  const pinned = rows.filter((r) => r.pinned);
  const table = useDataTable<GridRow, string>({
    rows: body,
    // A plain table has no pager, so it must never page: rows past the first page would be unreachable.
    paginate: plain ? false : "auto",
    search: !plain && body.length > SEARCH_FROM ? (r) => Object.values(r.cells).map((c) => c.t).join(" ") : undefined,
    getSortValue: (r, c) => r.cells[c]?.s,
  });
  const line = (r: GridRow, key: string | number, total = false) => (
    // `data-kbd-skip` is Hub's marker for a row that is not data: the keyboard navigation passes over totals.
    <tr key={key} id={r.id} data-kbd-skip={total || undefined}
      className={`border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 ${total ? "font-semibold bg-slate-50 dark:bg-slate-800/40" : ""}`}>
      {columns.map((c, ci) => {
        const cell = r.cells[c.key];
        const text = ci === 0 && r.href ? <Link href={r.href} className="text-plum-600 dark:text-plum-400 hover:underline">{cell?.t}</Link> : cell?.n ?? cell?.t;
        return <td key={c.key} className={`px-3 py-1.5 ${c.numeric ? "text-right tabular-nums" : "text-left"}`}>{text}</td>;
      })}
    </tr>
  );
  const grid = (
    <div className="max-h-[520px] overflow-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-700">
            {columns.map((c) => plain
              ? <th key={c.key} className={`px-3 py-2 font-medium text-slate-600 dark:text-slate-400 ${c.numeric ? "text-right" : "text-left"}`}>{c.label}</th>
              : <SortableTh key={c.key} label={c.label} align={c.numeric ? "right" : "left"} className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400" {...table.sortProps(c.key)} />)}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => line(r, i))}
          {table.rows.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-4 text-center text-slate-500 dark:text-slate-400">No rows match.</td></tr>}
          {pinned.map((r, i) => line(r, `p${i}`, true))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div>
      <div className="mb-2"><DataTableSearch table={table} label={searchLabel} /></div>
      {plain ? grid : (
        <TableKeyboardNav table={table} label={label ?? itemLabel}>
          {grid}
          <DataTablePager table={table} itemLabel={itemLabel} />
        </TableKeyboardNav>
      )}
    </div>
  );
}
