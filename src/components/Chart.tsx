"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmt, monthLabel, type Fmt } from "@/lib/format";

// Categorical colours are assigned by series position, in fixed order (never cycled).
const COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)", "var(--s7)", "var(--s8)"];

export interface Series {
  key: string;
  label: string;
  kind?: "line" | "bar" | "area";
  /** Index into the palette; defaults to the series position, so a colour follows its entity. */
  color?: number;
}
export interface RefLine { y: number; label: string }

interface Props {
  data: Record<string, string | number | null>[];
  x: string;
  series: Series[];
  fmt: Fmt;
  /** Series that stack (all bars with the same stack id). */
  stacked?: boolean;
  refLines?: RefLine[];
  height?: number;
  /** 'month' formats x as 'Nov 26'; 'text' leaves it alone. */
  xKind?: "month" | "text";
  /** Click a point to go deeper: a path with {x} standing for the clicked x value, e.g. "/pnl?period=m:{x}". */
  drill?: string;
  /** The data key {x} is filled from, when the link needs something other than the x value (a building's id). */
  drillKey?: string;
  /** Fix the y-axis domain, e.g. [0, 100] for percentages. */
  domain?: [number | "auto", number | "auto"];
}

const color = (s: Series, i: number) => COLORS[(s.color ?? i) % COLORS.length];

export function Chart({ data, x, series, fmt: f, stacked, refLines, height = 220, xKind = "month", domain, drill, drillKey }: Props) {
  const router = useRouter();
  const hasBar = series.some((s) => s.kind === "bar" || (!s.kind && stacked));
  const yDomain = domain ?? (hasBar ? ([0, "auto"] as [number, "auto"]) : undefined);
  const xf = (v: string) => (xKind === "month" ? monthLabel(String(v)) : String(v));
  const drillHref = (d: Props["data"][number] | undefined) => {
    const value = d?.[drillKey ?? x];
    return drill && value !== undefined && value !== null ? drill.replace("{x}", encodeURIComponent(String(value))) : null;
  };
  return (
    <div>
      {series.length >= 2 && (
        <div className="legend">
          {series.map((s, i) => (
            <span key={s.key}><i className="swatch" style={{ background: color(s, i) }} />{s.label}</span>
          ))}
          {refLines?.map((r) => <span key={r.label}><i className="swatch" style={{ background: "var(--axis)", height: 2 }} />{r.label}</span>)}
        </div>
      )}
      <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}
        style={drill ? { cursor: "pointer" } : undefined}
        onClick={drill ? (state: { activeLabel?: string | number }) => { const href = drillHref(data.find((d) => String(d[x]) === String(state?.activeLabel))); if (href) router.push(href); } : undefined}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={x} tickFormatter={xf} tickLine={false} axisLine={{ stroke: "var(--axis)" }} minTickGap={24} />
        <YAxis width={56} tickFormatter={(v: number) => fmt(v, f === "usd" ? "usd0" : f)} tickLine={false} axisLine={false} domain={yDomain} />
        <Tooltip content={<Tip fmt={f} series={series} xf={xf} />} cursor={{ stroke: "var(--axis)" }} />
        {refLines?.map((r) => (
          <ReferenceLine key={r.label} y={r.y} stroke="var(--axis)" strokeWidth={1.5} label={{ value: r.label, position: "insideTopRight", fill: "var(--ink-2)", fontSize: 11 }} />
        ))}
        {series.map((s, i) => {
          const c = color(s, i);
          if (s.kind === "bar" || (!s.kind && stacked)) {
            return <Bar key={s.key} dataKey={s.key} name={s.label} fill={c} barSize={stacked ? 18 : 14} stackId={stacked ? "a" : undefined}
              radius={stacked ? 0 : [4, 4, 0, 0]} stroke="var(--surface)" strokeWidth={stacked ? 2 : 0} isAnimationActive={false} />;
          }
          if (s.kind === "area") {
            return <Area key={s.key} dataKey={s.key} name={s.label} stroke={c} strokeWidth={2} fill={c} fillOpacity={0.1} dot={false} isAnimationActive={false} connectNulls />;
          }
          return <Line key={s.key} dataKey={s.key} name={s.label} stroke={c} strokeWidth={2} dot={false} strokeLinecap="round" strokeLinejoin="round"
            activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }} isAnimationActive={false} connectNulls />;
        })}
      </ComposedChart>
      </ResponsiveContainer>
      <details>
        <summary>Table view{drill ? ` · click ${hasBar ? "a bar" : "a point"} on the chart to drill in` : ""}</summary>
        <div className="scroll">
          <table>
            <thead><tr><th>{x === "month" ? "Month" : x}</th>{series.map((s) => <th className="n" key={s.key}>{s.label}</th>)}</tr></thead>
            <tbody>
              {[...data].reverse().map((d) => (
                <tr key={String(d[x])}><td>{drillHref(d) ? <Link href={drillHref(d)!} className="row-link">{xf(String(d[x]))}</Link> : xf(String(d[x]))}</td>{series.map((s) => <td className="n" key={s.key}>{fmt(d[s.key] as number | null, f)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

interface TipProps {
  active?: boolean;
  payload?: { dataKey?: string; value?: number | null; name?: string }[];
  label?: string;
  fmt: Fmt;
  series: Series[];
  xf: (v: string) => string;
}
function Tip({ active, payload, label, fmt: f, series, xf }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tooltip">
      <div className="t">{xf(String(label))}</div>
      {payload.map((p, i) => {
        const idx = series.findIndex((s) => s.key === p.dataKey);
        return (
          <div className="r" key={String(p.dataKey)}>
            <span><i className="swatch" style={{ background: color(series[idx] ?? series[i], idx < 0 ? i : idx), marginRight: 5 }} />{p.name}</span>
            <b>{fmt(p.value ?? null, f)}</b>
          </div>
        );
      })}
    </div>
  );
}
