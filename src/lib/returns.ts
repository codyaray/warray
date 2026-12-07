// Returns on equity, built one way for every page that shows them. Pure: no database, no clock.
// Definitions are in docs/METRICS.md ("Returns on equity").
import { entityRollups, type PropertyView } from "@/lib/metrics/portfolio";

/** US residential rental buildings depreciate straight-line over 27.5 years (IRS Publication 527). */
export const RESIDENTIAL_RECOVERY_YEARS = 27.5;

export type ReturnAssumptions = { appreciation_rate: number | null; land_share: number | null; tax_rate: number | null };

/** What a set of buildings is worth, what is owed and invested, and what they earn in a year apart from cash. */
export type Position = {
  value: number;
  /** Null when the debt for this selection cannot be worked out (see `problem`). */
  debt: number | null;
  equity: number | null;
  invested: number | null;
  /** A year of each, from the last 12 closed months. */
  noi: number; stabNoi: number; interest: number; principal: number; distributions: number;
  distributionsToDate: number;
  appreciation: number | null;
  taxSavings: number | null;
  /** Why the percentages are missing, if the selection itself is the reason. */
  problem: string | null;
};

const total = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
/** Sum, or null if any part is unknown: a partial total would understate without saying so. */
const totalKnown = <T,>(xs: T[], f: (x: T) => number | null) =>
  xs.reduce<number | null>((s, x) => { const v = f(x); return s === null || v === null ? null : s + v; }, 0);

const entityKey = (p: PropertyView) => p.entity ?? p.name;

/**
 * The debt carried by `mine`, out of one owner entity's buildings `all`. One loan can cover several buildings: if the
 * selection is only part of the entity, the balance is split by interest paid, which works only when the payments
 * are booked on every building.
 */
function entityDebt(all: PropertyView[], mine: PropertyView[]): number | null {
  const hasLoan = all.some((p) => p.lender !== null || p.loan_balance !== null || p.interest_t12 + p.principal_t12 !== 0);
  if (!hasLoan) return 0;
  const balance = entityRollups(all)[0].loan_balance;
  if (balance === null) return null;
  if (mine.length === all.length) return balance;
  if (!all.every((p) => p.interest_t12 > 0)) return null;
  return (balance * total(mine, (p) => p.interest_t12)) / total(all, (p) => p.interest_t12);
}

export function annualDepreciation(p: PropertyView, a: ReturnAssumptions): number | null {
  if (p.annual_depreciation !== null) return p.annual_depreciation;
  if (p.purchase_price === null || a.land_share === null) return null;
  return (p.purchase_price * (1 - a.land_share / 100)) / RESIDENTIAL_RECOVERY_YEARS;
}

/** The position of the buildings in `ids` (null = all). `all` must be every property, so shared loans can be split. */
export function position(all: PropertyView[], ids: number[] | null, a: ReturnAssumptions): Position {
  const wanted = ids === null ? null : new Set(ids);
  const mine = wanted === null ? all : all.filter((p) => wanted.has(p.property_id));
  const entities = [...new Set(mine.map(entityKey))];
  const debt = totalKnown(entities, (e) => entityDebt(all.filter((p) => entityKey(p) === e), mine.filter((p) => entityKey(p) === e)));
  const unvaluedNames = mine.filter((p) => p.value_mid <= 0).map((p) => p.name);
  const unvalued = unvaluedNames.length;
  const value = total(mine, (p) => p.value_mid);
  const problem = debt === null ? "The loan is shared with other buildings or has no balance: view the whole owner entity, or enter balances."
    : unvalued ? `No value estimate for ${unvaluedNames.join(", ")} (recent NOI is not positive): enter an appraisal or broker value.` : null;
  const invested = totalKnown(mine, (p) => { const v = p.cash_invested ?? p.contributions; return v > 0 ? v : null; });
  return {
    value, debt,
    equity: problem === null && debt !== null ? value - debt : null,
    // A loan that cannot be split also means this selection's debt payments, and so its cash flow, are not its own.
    invested: debt === null || !mine.length ? null : invested,
    noi: total(mine, (p) => p.noi_t12), stabNoi: total(mine, (p) => p.stab_noi),
    interest: total(mine, (p) => p.interest_t12), principal: total(mine, (p) => p.principal_t12),
    distributions: total(mine, (p) => p.dist_t12), distributionsToDate: total(mine, (p) => p.distributions),
    appreciation: a.appreciation_rate === null || unvalued ? null : (value * a.appreciation_rate) / 100,
    taxSavings: a.tax_rate === null ? null : totalKnown(mine, (p) => { const d = annualDepreciation(p, a); return d === null ? null : (d * a.tax_rate!) / 100; }),
    problem,
  };
}

/** A percentage return, or null where there is no meaningful base (unknown, zero or negative equity). */
export const returnOn = (amount: number | null, base: number | null): number | null =>
  amount === null || base === null || base <= 0 ? null : (100 * amount) / base;

export type ReturnKey = "cash" | "paydown" | "appreciation" | "tax";
export type ReturnStep = { key: ReturnKey; label: string; amount: number | null; onEquity: number | null; onInvested: number | null };

/** The four numerators, each adding one more source of return to the one before. */
export function ladder(p: Position, cash: number, principal: number = p.principal): ReturnStep[] {
  const parts: [ReturnKey, string, number | null][] = [
    ["cash", "Cash", cash],
    ["paydown", "Cash + loan paydown", principal],
    ["appreciation", "Cash + paydown + appreciation", p.appreciation],
    ["tax", "Cash + paydown + appreciation + depreciation tax savings", p.taxSavings],
  ];
  let running: number | null = 0;
  return parts.map(([key, label, part]) => {
    running = running === null || part === null ? null : running + part;
    return { key, label, amount: running, onEquity: returnOn(running, p.equity), onInvested: returnOn(running, p.invested) };
  });
}

/** Last 12 months, cash after debt service. */
export const actualLadder = (p: Position) => ladder(p, p.noi - p.interest - p.principal);
/** Same debt payments against stabilised NOI (the run-rate used for valuation). */
export const runRateLadder = (p: Position) => ladder(p, p.stabNoi - p.interest - p.principal);
