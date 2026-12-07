/** How the P&L groups operating expense: AppFolio's categories, or the owner's cost types. */
export type PnlView = "category" | "cost";

export const parseView = (v: string | undefined): PnlView => (v === "cost" ? "cost" : "category");

/** Link to the lines behind one cost type's operating expense, for the same scope and period as the P&L. */
export function costTypeHref(type: string, opts: { period: string; e?: string; job?: string }) {
  const params = new URLSearchParams({ type, class: "opex", period: opts.period });
  if (opts.e) params.set("e", opts.e);
  if (opts.job) params.set("job", opts.job);
  return `/costs/detail?${params.toString()}`;
}

export const OTHER_SERIES = "__other";

/**
 * A chart has a fixed number of colours, so keep the biggest `max - 1` groups and add the rest into one "All other"
 * series. Totals per row are unchanged.
 */
export function foldSeries(rows: Record<string, string | number | null>[], keys: string[], max = 8) {
  const total = (k: string) => rows.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const ranked = [...keys].sort((a, b) => total(b) - total(a));
  if (ranked.length <= max) return { rows, series: ranked.map((k) => ({ key: k, label: k })) };
  const kept = ranked.slice(0, max - 1);
  const rest = ranked.slice(max - 1);
  return {
    rows: rows.map((r) => ({ ...r, [OTHER_SERIES]: rest.reduce((s, k) => s + Number(r[k] ?? 0), 0) })),
    series: [...kept.map((k) => ({ key: k, label: k })), { key: OTHER_SERIES, label: "All other" }],
  };
}
