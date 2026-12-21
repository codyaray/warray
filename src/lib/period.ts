// A reporting period for the drill-down pages: whole closed months, `from` inclusive and `to` exclusive.
// The current month is partial on a cash-basis ledger, so the defaults stop at the last closed month.

export interface Period { id: string; label: string; from: string; to: string; months: number }

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addMonths = (d: Date, n: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;

export const PERIOD_CHOICES = [
  { id: "t12", label: "Last 12 months" },
  { id: "t3", label: "Last 3 months" },
  { id: "ytd", label: "Year to date" },
  { id: "last", label: "Last month" },
] as const;

/** A custom range of whole months, both ends included, given as `YYYY-MM` in either order. */
export function rangeId(a: string, b: string): string {
  const [from, to] = [a, b].sort();
  return from === to ? `m:${from}` : `r:${from}:${to}`;
}

export function parsePeriod(raw?: string, now = new Date()): Period {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)); // first of this month, exclusive
  const make = (id: string, label: string, from: Date, to: Date): Period => ({
    id, label, from: iso(from), to: iso(to), months: (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth(),
  });
  const m = raw?.match(/^m:(\d{4})-(\d{2})$/);
  if (m) {
    const from = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
    return make(raw!, monthName(from), from, addMonths(from, 1));
  }
  const r = raw?.match(/^r:(\d{4}-(?:0[1-9]|1[0-2])):(\d{4}-(?:0[1-9]|1[0-2]))$/);
  if (r) {
    const [from, last] = [r[1], r[2]].sort().map((s) => new Date(`${s}-01T00:00:00Z`));
    return make(raw!, `${monthName(from)} – ${monthName(last)}`, from, addMonths(last, 1));
  }
  const y = raw?.match(/^y(\d{2})$/);
  if (y) {
    const from = new Date(Date.UTC(2000 + Number(y[1]), 0, 1));
    return make(raw!, `${from.getUTCFullYear()}`, from, new Date(Date.UTC(from.getUTCFullYear() + 1, 0, 1)));
  }
  if (raw === "ytd") {
    const jan = new Date(Date.UTC(end.getUTCMonth() === 0 ? end.getUTCFullYear() - 1 : end.getUTCFullYear(), 0, 1));
    return make("ytd", `${jan.getUTCFullYear()} year to date`, jan, end);
  }
  if (raw === "t3") return make("t3", `Last 3 months to ${monthName(addMonths(end, -1))}`, addMonths(end, -3), end);
  if (raw === "last") return make("last", monthName(addMonths(end, -1)), addMonths(end, -1), end);
  return make("t12", `Last 12 months to ${monthName(addMonths(end, -1))}`, addMonths(end, -12), end);
}

/** The choices for the header's period picker: the usual ranges, each year, and each of the last 12 closed months. */
export function periodOptions(now = new Date()): { id: string; label: string; group: string }[] {
  const out: { id: string; label: string; group: string }[] = PERIOD_CHOICES.map((c) => ({ id: c.id, label: c.label, group: "Ranges" }));
  for (let y = now.getUTCFullYear(); y >= 2025; y--) out.push({ id: `y${String(y).slice(2)}`, label: `${y}`, group: "Calendar year" });
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  for (let i = 1; i <= 12; i++) {
    const d = addMonths(end, -i);
    out.push({ id: `m:${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`, label: monthName(d), group: "Month" });
  }
  return out;
}
