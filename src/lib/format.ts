export type Fmt = "usd" | "usd0" | "usd2" | "pct" | "pct0" | "num" | "days" | "x";

const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmt(v: number | null | undefined, f: Fmt): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "n/a";
  switch (f) {
    case "usd": return `${v < 0 ? "-" : ""}$${nf0.format(Math.abs(v))}`;
    case "usd2": return `${v < 0 ? "-" : ""}$${nf2.format(Math.abs(v))}`;
    case "usd0": return `${v < 0 ? "-" : ""}$${compact(Math.abs(v))}`;
    case "pct": return `${nf1.format(v)}%`;
    case "pct0": return `${nf0.format(v)}%`;
    case "days": return `${nf1.format(v)} d`;
    case "x": return `${nf2.format(v)}x`;
    default: return nf0.format(v);
  }
}

function compact(v: number): string {
  if (v >= 1_000_000) return `${nf1.format(v / 1_000_000)}M`;
  if (v >= 1_000) return `${nf1.format(v / 1_000)}K`;
  return nf0.format(v);
}

/** 'YYYY-MM-DD' or 'YYYY-MM' to 'Nov 26'. */
export function monthLabel(m: string): string {
  const [y, mo] = m.split("-");
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[Number(mo) - 1]} ${y.slice(2)}`;
}

export const pct = (num: number, den: number): number | null => (den ? (100 * num) / den : null);

/** The calendar day (YYYY-MM-DD) of a timestamp in a time zone; the runtime's own if none is given. */
export function isoDay(iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}
