"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { parsePeriod } from "@/lib/period";
import { PERIOD_COOKIE } from "@/lib/period-cookie";

type Option = { id: string; label: string; group: string };

const ITEM = "rounded-md text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-plum-500";
const IDLE = "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700";
const ACTIVE = "bg-slate-900 font-medium text-white dark:bg-slate-100 dark:text-slate-900";
const HEADING = "px-2 pb-1 pt-2 text-xs font-semibold text-slate-500 dark:text-slate-400";

/**
 * Reporting period for every page that reports over time, and the only control for it. Saved in a cookie, like the scope.
 * A `?period=` in the address (from a drill-down link) wins over the cookie, so picking here removes it.
 */
export function PeriodPicker({ options, selectedId }: { options: Option[]; selectedId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const fromUrl = params.get("period");
  const current = fromUrl ? parsePeriod(fromUrl).id : selectedId;
  const label = options.find((o) => o.id === current)?.label ?? parsePeriod(current).label;

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    const onPointer = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function pick(id: string) {
    document.cookie = `${PERIOD_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
    close();
    if (fromUrl) {
      const rest = new URLSearchParams(params.toString());
      rest.delete("period");
      const query = rest.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
    router.refresh();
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

  return (
    <div ref={root} className="relative" onKeyDown={(e) => { if (open && e.key === "Escape") { e.preventDefault(); close(); } }}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={`Reporting period: ${label}`} onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 whitespace-nowrap rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-plum-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700">
        {label}
        <Icon name="chevron" className={`h-4 w-4 text-slate-500 dark:text-slate-400 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="dialog" aria-label="Reporting period"
          className="absolute right-0 top-full z-overlay mt-1 max-h-[70vh] w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-800">
          <div className="flex flex-col">{inGroup("Ranges").map((o) => button(o, o.label, "px-2 py-1.5 text-left"))}</div>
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
        </div>
      )}
    </div>
  );
}
