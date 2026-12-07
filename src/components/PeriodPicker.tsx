"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { useHeaderChoice } from "@/lib/hooks/useHeaderChoice";
import { parsePeriod, rangeId } from "@/lib/period";
import { PERIOD_COOKIE } from "@/lib/period-cookie";

type Option = { id: string; label: string; group: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ITEM = "rounded-md text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-plum-500";
const IDLE = "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700";
const ACTIVE = "bg-slate-900 font-medium text-white dark:bg-slate-100 dark:text-slate-900";
const BETWEEN = "bg-slate-200 text-slate-900 dark:bg-slate-600 dark:text-slate-100";
const HEADING = "px-2 pb-1 pt-2 text-xs font-semibold text-slate-500 dark:text-slate-400";

/**
 * Reporting period for every page that reports over time, and the only control for it. Saved in a cookie, like the scope.
 * `firstMonth` (`YYYY-MM`) is the oldest month with data: a custom range can start there.
 */
export function PeriodPicker({ options, selectedId, firstMonth }: { options: Option[]; selectedId: string; firstMonth: string }) {
  const { fromUrl, choose } = useHeaderChoice(PERIOD_COOKIE, "period");
  const [open, setOpen] = useState(false);
  // The custom-range view: the year on screen, and the first month once it is clicked. Null shows the presets.
  const [range, setRange] = useState<{ year: number; start: string | null } | null>(null);
  const inRange = range !== null;
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const current = fromUrl ? parsePeriod(fromUrl).id : selectedId;
  const label = options.find((o) => o.id === current)?.label ?? parsePeriod(current).label;

  // Keep focus inside the panel as it opens and changes view, so Escape still reaches it.
  useEffect(() => {
    if (!open) return;
    const panel = root.current?.querySelector('[role="dialog"]');
    (panel?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? panel?.querySelector("button"))?.focus();
  }, [open, inRange]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function pick(id: string) {
    close();
    choose(id);
  }

  const button = (o: Option, text: string, className: string) => (
    <button key={o.id} type="button" aria-pressed={o.id === current} aria-label={o.label} onClick={() => pick(o.id)}
      className={`${ITEM} ${o.id === current ? ACTIVE : IDLE} ${className}`}>
      {text}
    </button>
  );
  const inGroup = (group: string) => options.filter((o) => o.group === group);
  // Month labels read "Mar 2026": one block per year, newest year first, months in calendar order.
  const months = [...inGroup("Month")].sort((a, b) => a.id.localeCompare(b.id));
  const monthYears = [...new Set(months.map((o) => o.label.split(" ")[1]))].reverse();

  // The newest month option is the last closed month: a range can't reach past it.
  const lastMonth = months.at(-1)!.id.slice(2);
  const chosen = parsePeriod(current);
  const custom = current.startsWith("r:");
  // `to` is exclusive: the day before it is in the last month of the period.
  const lastOfChosen = new Date(Date.parse(chosen.to) - 86_400_000).toISOString().slice(0, 7);

  function clickMonth(month: string) {
    if (range!.start) pick(rangeId(range!.start, month));
    else setRange({ ...range!, start: month });
  }

  function rangeView({ year, start }: { year: number; start: string | null }) {
    const arrow = (label: string, text: string, to: number, off: boolean) => (
      <button type="button" aria-label={label} aria-disabled={off} onClick={() => { if (!off) setRange({ year: to, start }); }}
        className={`${ITEM} ${IDLE} px-3 py-1 aria-disabled:opacity-30`}>{text}</button>
    );
    return (
      <>
        <button type="button" onClick={() => setRange(null)} className={`${ITEM} ${IDLE} px-2 py-1`}>← Presets</button>
        <div className="mt-1 flex items-center justify-between">
          {arrow("Previous year", "‹", year - 1, year <= Number(firstMonth.slice(0, 4)))}
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{year}</span>
          {arrow("Next year", "›", year + 1, year >= Number(lastMonth.slice(0, 4)))}
        </div>
        <div className="mt-1 grid grid-cols-4 gap-1">
          {MONTHS.map((name, i) => {
            const month = `${year}-${String(i + 1).padStart(2, "0")}`;
            const off = month < firstMonth || month > lastMonth;
            // The chosen period as a span: solid ends, tinted months between. A started pick replaces it.
            const date = `${month}-01`;
            const selected = start ? month === start : date >= chosen.from && date < chosen.to;
            const end = selected && (!!start || date === chosen.from || month === lastOfChosen);
            return (
              <button key={month} type="button" aria-label={`${name} ${year}`} aria-pressed={selected} disabled={off} onClick={() => clickMonth(month)}
                className={`${ITEM} ${end ? ACTIVE : selected ? BETWEEN : IDLE} py-1.5 disabled:pointer-events-none disabled:opacity-30`}>
                {name}
              </button>
            );
          })}
        </div>
        <p role="status" className="px-2 pt-2 text-xs text-slate-500 dark:text-slate-400">
          {start ? `From ${parsePeriod(`m:${start}`).label}. Pick the last month.` : "Pick the first month."}
        </p>
      </>
    );
  }

  return (
    <div ref={root} className="relative" onKeyDown={(e) => { if (open && e.key === "Escape") { e.preventDefault(); close(); } }}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`Reporting period: ${label}`} onClick={() => { setRange(null); setOpen((o) => !o); }}
        className="flex items-center gap-2 whitespace-nowrap rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700">
        {label}
        <Icon name="chevron" className={`h-4 w-4 text-slate-500 dark:text-slate-400 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="dialog" aria-label="Reporting period"
          className="absolute right-0 top-full z-overlay mt-1 max-h-[70vh] w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-800">
          {range ? rangeView(range) : (
            <>
            <div className="flex flex-col">
              {inGroup("Ranges").map((o) => button(o, o.label, "px-2 py-1.5 text-left"))}
              <button type="button" aria-pressed={custom} onClick={() => setRange({ year: Number((custom ? chosen.from : lastMonth).slice(0, 4)), start: null })}
                className={`${ITEM} ${custom ? ACTIVE : IDLE} px-2 py-1.5 text-left`}>
                Custom range…
              </button>
            </div>
            <div className="mt-2 border-t border-slate-200 dark:border-slate-700">
              <div className={HEADING}>Year</div>
              <div className="grid grid-cols-4 gap-1">{inGroup("Calendar year").map((o) => button(o, o.label, "py-1.5"))}</div>
            </div>
            <div className="mt-2 border-t border-slate-200 dark:border-slate-700">
              {monthYears.map((year) => (
                <div key={year}>
                  <div className={HEADING}>{year}</div>
                  <div className="grid grid-cols-4 gap-1">{months.filter((o) => o.label.endsWith(year)).map((o) => button(o, o.label.split(" ")[0], "py-1.5"))}</div>
                </div>
              ))}
            </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
