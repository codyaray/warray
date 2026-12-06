"use client";

import { useRouter } from "next/navigation";
import { PERIOD_COOKIE } from "@/lib/period-cookie";

/** Reporting period for every page that reports over time. Saved in a cookie, like the scope. */
export function PeriodPicker({ options, selectedId }: { options: { id: string; label: string; group: string }[]; selectedId: string }) {
  const router = useRouter();
  const groups = [...new Set(options.map((o) => o.group))];
  return (
    <select
      aria-label="Reporting period"
      value={options.some((o) => o.id === selectedId) ? selectedId : ""}
      onChange={(e) => {
        document.cookie = `${PERIOD_COOKIE}=${encodeURIComponent(e.target.value)}; path=/; max-age=31536000; samesite=lax`;
        router.refresh();
      }}
      className="w-44 rounded border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-plum-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
    >
      {!options.some((o) => o.id === selectedId) && <option value="">Custom period</option>}
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {options.filter((o) => o.group === g).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
