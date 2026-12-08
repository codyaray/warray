// The owner view's arithmetic and note handling (docs/METRICS.md, "Owner view").

export const SECTIONS = {
  updates: "Updates",
  cash: "Bank balances",
  delinquency: "Delinquency",
  leasing: "Leasing",
  maintenance: "Maintenance",
} as const;
export type Section = keyof typeof SECTIONS;
export const isSection = (v: unknown): v is Section => typeof v === "string" && Object.hasOwn(SECTIONS, v);

export interface Note {
  id: number;
  section: Section;
  unit_id: number | null;
  /** The group, building or unit the note is about. */
  about: string;
  body: string;
  written_on: string;
  done_on: string | null;
}

/** A note's subject as the form sends it: a property group, a building or a unit. */
export function parseTarget(v: string): { kind: "group" | "property" | "unit"; id: number } | null {
  const m = /^([gpu]):([1-9]\d{0,14})$/.exec(v);
  if (!m) return null;
  return { kind: m[1] === "g" ? "group" : m[1] === "p" ? "property" : "unit", id: Number(m[2]) };
}

/** What has been said about one unit in one section, newest first, for its table row. */
export const unitComment = (notes: Note[], section: Section, unitId: number | null): string =>
  unitId === null ? "" : notes.filter((n) => n.section === section && n.unit_id === unitId && !n.done_on).map((n) => n.body).join(" · ");

export interface PropertyCash { property_id: number; operating: number; monthly_need: number }
export interface Entity { property_id: number; entity: string; building: string; unpaid_bills: number }
export interface EntityCash {
  entity: string;
  buildings: number;
  operating: number;
  unpaid_bills: number;
  after_bills: number;
  monthly_need: number;
  /** Months of expenses and debt service the cash covers once unpaid bills are paid; null with no spending history. */
  cover: number | null;
}

const cents = (v: number) => Math.round(v * 100) / 100;

/**
 * Cash by owner entity. Buildings of one entity pay each other's bills, so only the entity total means anything.
 * An entity with one building in view goes by the building's name. Sorted with the thinnest cover first.
 */
export function cashByEntity(cash: PropertyCash[], entities: Entity[]): EntityCash[] {
  const byId = new Map(entities.map((e) => [e.property_id, e]));
  const totals = new Map<string, { buildings: number; building?: string; operating: number; unpaid: number; need: number }>();
  for (const c of cash) {
    const e = byId.get(c.property_id);
    const name = e?.entity ?? "No owner entity";
    const t = totals.get(name) ?? { buildings: 0, operating: 0, unpaid: 0, need: 0 };
    totals.set(name, { buildings: t.buildings + 1, building: e?.building, operating: t.operating + c.operating, unpaid: t.unpaid + (e?.unpaid_bills ?? 0), need: t.need + c.monthly_need });
  }
  return [...totals].map(([entity, t]) => {
    const after = cents(t.operating - t.unpaid);
    return { entity: t.buildings === 1 ? (t.building ?? entity) : entity, buildings: t.buildings, operating: cents(t.operating), unpaid_bills: cents(t.unpaid), after_bills: after, monthly_need: cents(t.need), cover: t.need > 0 ? after / t.need : null };
  }).sort((a, b) => (a.cover ?? Infinity) - (b.cover ?? Infinity) || a.entity.localeCompare(b.entity));
}

/** AppFolio keeps every tag ever added, oldest first: show the latest few. */
export function latestTags(tags: string | null, keep = 3): string {
  const all = (tags ?? "").split(",").map((t) => t.trim()).filter(Boolean);
  const shown = all.slice(-keep).join(", ");
  return all.length > keep ? `${shown} (+${all.length - keep} earlier)` : shown;
}
