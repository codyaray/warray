import { cookies } from "next/headers";
import { query } from "@/lib/db";

// The dashboards can be narrowed to one property or one portfolio (an owner entity inside the Warray
// group). The choice lives in a cookie, not in the URL: tab paths stay clean (Hub's "tabs are paths"
// rule drops query strings on a tab switch) and the choice carries across every dashboard.

import { SCOPE_COOKIE } from "@/lib/scope-cookie";
export { SCOPE_COOKIE };

export interface ScopeOption { id: string; name: string; detail: string }
export interface Scope {
  id: string;
  label: string;
  /** Property ids in scope, or null for everything (queries treat null as "no filter"). */
  ids: number[] | null;
  isAll: boolean;
}

interface PropertyRow { property_id: number; property_name: string; unit_count: number; portfolio_id: number | null; portfolio_name: string | null; property_group_id: number | null }

/** Names for the imported AppFolio property groups, and the one the dashboards open on (app.property_groups). */
interface GroupRow { group_id: number; name: string; is_default: boolean }
async function groupRows(): Promise<GroupRow[]> {
  return query<GroupRow>("select group_id, name, is_default from app.property_groups");
}
const nameIn = (rows: GroupRow[], id: number) => rows.find((g) => g.group_id === id)?.name ?? `Property group ${id}`;
const defaultGroupIn = (rows: GroupRow[]) => rows.find((g) => g.is_default)?.group_id ?? null;

/** The scope id the dashboards open on: the default group, or everything when none is marked. */
export async function defaultScopeId(): Promise<string> {
  const d = defaultGroupIn(await groupRows());
  return d === null ? "all" : `grp:${d}`;
}

async function properties(): Promise<PropertyRow[]> {
  return query<PropertyRow>("select property_id, property_name, unit_count, portfolio_id, portfolio_name, property_group_id from silver.properties order by property_name");
}

const count = (n: number) => `${n} ${n === 1 ? "property" : "properties"}`;
const units = (ps: PropertyRow[]) => ps.reduce((s, p) => s + (p.unit_count ?? 0), 0);

export async function scopeOptions(): Promise<ScopeOption[]> {
  const [props, groups] = await Promise.all([properties(), groupRows()]);
  const groupName = (id: number) => nameIn(groups, id);
  const dflt = defaultGroupIn(groups);
  const groupIds = [...new Set(props.map((p) => p.property_group_id).filter((g): g is number => g !== null))].sort((a, b) => (a === dflt ? -1 : b === dflt ? 1 : a - b));
  const out: ScopeOption[] = groupIds.map((g) => {
    const mine = props.filter((p) => p.property_group_id === g);
    return { id: `grp:${g}`, name: groupName(g), detail: `Property group · ${count(mine.length)} · ${units(mine)} units` };
  });
  if (groupIds.length > 1) out.push({ id: "all", name: "All imported properties", detail: `Every group · ${count(props.length)} · ${units(props)} units` });
  // Owner entities (portfolios) are listed per group, because one portfolio can span several groups.
  for (const g of groupIds) {
    const byPortfolio = new Map<number, PropertyRow[]>();
    for (const p of props.filter((x) => x.property_group_id === g && x.portfolio_id !== null)) byPortfolio.set(p.portfolio_id!, [...(byPortfolio.get(p.portfolio_id!) ?? []), p]);
    for (const [pid, mine] of byPortfolio) out.push({ id: `g:${pid}@${g}`, name: mine[0].portfolio_name ?? `Portfolio ${pid}`, detail: `Portfolio in ${groupName(g)} · ${count(mine.length)} · ${units(mine)} units` });
  }
  for (const p of props) out.push({ id: `p:${p.property_id}`, name: p.property_name ?? `Property ${p.property_id}`, detail: `Property · ${p.unit_count} units${p.property_group_id ? ` · ${groupName(p.property_group_id)}` : ""}` });
  return out;
}

/** The scope from the cookie, or `override` (a drill-down link such as ?e=p:36) when given. */
export async function getScope(override?: string): Promise<Scope> {
  const groups = await groupRows();
  const dflt = defaultGroupIn(groups);
  const groupName = (id: number) => nameIn(groups, id);
  const raw = override || ((await cookies()).get(SCOPE_COOKIE)?.value ?? (dflt === null ? "all" : `grp:${dflt}`));
  const everything: Scope = { id: "all", label: "All imported properties", ids: null, isAll: dflt === null };
  if (raw === "all") return everything;
  const props = await properties();
  const [kind, rest = ""] = raw.split(":");
  const [idText, groupText] = rest.split("@");
  const id = Number(idText);
  const defaults = (): Scope => {
    const mine = props.filter((p) => dflt !== null && p.property_group_id === dflt);
    return mine.length ? { id: `grp:${dflt}`, label: groupName(dflt!), ids: mine.map((p) => p.property_id), isAll: true } : { ...everything, isAll: true };
  };
  if (kind === "grp") {
    const mine = props.filter((p) => p.property_group_id === id);
    // isAll marks the default view (the Warray group): the scope note stays quiet there.
    if (mine.length) return { id: raw, label: groupName(id), ids: mine.map((p) => p.property_id), isAll: id === dflt };
  }
  if (kind === "g") {
    const inGroup = props.filter((p) => p.portfolio_id === id && (groupText ? p.property_group_id === Number(groupText) : true));
    if (inGroup.length) return { id: raw, label: inGroup[0].portfolio_name ?? `Portfolio ${id}`, ids: inGroup.map((p) => p.property_id), isAll: false };
  }
  if (kind === "p") {
    const one = props.find((p) => p.property_id === id);
    if (one) return { id: raw, label: one.property_name ?? `Property ${id}`, ids: [one.property_id], isAll: false };
  }
  return defaults(); // unknown or stale cookie
}

/** SQL predicate narrowing `col` to the scope; the ids array is always parameter $1. */
export const inScope = (col: string) => `($1::bigint[] is null or ${col} = any($1::bigint[]))`;

/** Run a query with the scope's property ids as $1 (null means no filter). */
export const sq = <T = Record<string, unknown>>(sql: string, ids: number[] | null) => query<T>(sql, [ids]);
