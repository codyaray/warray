import { query } from "@/lib/db";
import { parsePeriod, type Period } from "@/lib/period";
import { inScope } from "@/lib/scope";

// Valuation, returns, debt and tax-program screens. Everything here is an ESTIMATE built from the ledger plus the
// few inputs AppFolio cannot supply (app.property_inputs, app.settings). Each figure says which it is.

export type Settings = { cap_rate_low: number; cap_rate_high: number; target_ltv: number; target_dscr: number; market_rate: number | null; appreciation_rate: number | null; land_share: number | null; tax_rate: number | null };

export type PropertyView = {
  property_id: number; name: string; street: string; city: string; state: string; zip: string; type: string; entity: string | null;
  units: number; occupied: number; sqft: number | null; year_built: number | null;
  // inputs (null = not entered)
  acquired_on: string | null; purchase_price: number | null; cap_rate: number | null; appraised_value: number | null; appraised_on: string | null;
  loan_balance: number | null; loan_balance_as_of: string | null; loan_type: string | null; prepay_ends_on: string | null; prepay_terms: string | null; market_rate: number | null; notes: string | null;
  cash_invested: number | null; annual_depreciation: number | null;
  // from the ledger
  // The same six, for the header's period scaled to a year (see `asPeriod`).
  noi_p: number; rev_p: number; opex_p: number; interest_p: number; principal_p: number; dist_p: number;
  noi_t12: number; noi_run: number; rev_t12: number; opex_t12: number; interest_t12: number; principal_t12: number; dist_t12: number;
  tax_t3: number; tax_est_annual: number; contributions: number; distributions: number; gl_basis: number; gl_loan_proceeds: number; avg_rent: number | null;
  repair_spend_24m: number;
  lender: string | null; rate: number | null; maturity: string | null;
  // estimates
  stab_noi: number; debt_service: number; value_low: number; value_mid: number; value_high: number; value_basis: string;
  ltv: number | null; dscr: number | null; basis_used: number | null;
};

export async function loadSettings(): Promise<Settings> {
  const rows = await query<{ key: string; value: number | null }>("select key, value from app.settings");
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { cap_rate_low: m.cap_rate_low ?? 6, cap_rate_high: m.cap_rate_high ?? 6.8, target_ltv: m.target_ltv ?? 75, target_dscr: m.target_dscr ?? 1.25, market_rate: m.market_rate ?? null, appreciation_rate: m.appreciation_rate ?? null, land_share: m.land_share ?? null, tax_rate: m.tax_rate ?? null };
}

/**
 * The buildings with their yearly ledger figures taken from the chosen period (scaled to 12 months) instead of the last
 * 12 months. Values, loans and everything else stay as they are: valuation is not a period figure.
 */
export const asPeriod = (props: PropertyView[]): PropertyView[] => props.map((p) => ({
  ...p, noi_t12: p.noi_p, rev_t12: p.rev_p, opex_t12: p.opex_p, interest_t12: p.interest_p, principal_t12: p.principal_p, dist_t12: p.dist_p,
}));

export async function portfolioData(ids: number[] | null, period: Period = parsePeriod()) {
  const settings = await loadSettings();
  const base = await query<Record<string, unknown> & { property_id: number }>(`
    with last_tax as (select max(month) m from gold.pnl_monthly where account_name = 'Property Tax' and amount <> 0),
    fin as (
      select p.property_id,
        coalesce(sum(case when p.account_class in ('rent_income','other_income') then p.amount when p.account_class = 'operating_expense' then -p.amount else 0 end)
          filter (where p.month >= date_trunc('month', current_date) - interval '12 months' and p.month < date_trunc('month', current_date)), 0) noi_t12,
        coalesce(sum(case when p.account_class in ('rent_income','other_income') then p.amount when p.account_class = 'operating_expense' then -p.amount else 0 end)
          filter (where p.month >= date_trunc('month', current_date) - interval '3 months' and p.month < date_trunc('month', current_date)), 0) * 4 noi_run,
        coalesce(sum(p.amount) filter (where p.account_class in ('rent_income','other_income') and p.month >= date_trunc('month', current_date) - interval '12 months' and p.month < date_trunc('month', current_date)), 0) rev_t12,
        coalesce(sum(p.amount) filter (where p.account_class = 'operating_expense' and p.month >= date_trunc('month', current_date) - interval '12 months' and p.month < date_trunc('month', current_date)), 0) opex_t12,
        coalesce(sum(p.amount) filter (where p.account_class = 'debt_interest' and p.month >= date_trunc('month', current_date) - interval '12 months' and p.month < date_trunc('month', current_date)), 0) interest_t12,
        coalesce(sum(p.amount) filter (where p.account_class = 'debt_principal' and p.month >= date_trunc('month', current_date) - interval '12 months' and p.month < date_trunc('month', current_date)), 0) principal_t12,
        coalesce(sum(p.amount) filter (where p.account_class = 'owner_distribution' and p.month >= date_trunc('month', current_date) - interval '12 months' and p.month < date_trunc('month', current_date)), 0) dist_t12,
        coalesce(sum(p.amount) filter (where p.account_name = 'Property Tax' and p.month >= date_trunc('month', current_date) - interval '3 months' and p.month < date_trunc('month', current_date)), 0) tax_t3,
        coalesce(sum(p.amount) filter (where p.account_name = 'Property Tax' and p.month > (select m from last_tax) - interval '12 months' and p.month <= (select m from last_tax)), 0) tax_est_annual,
        coalesce(sum(case when p.account_class in ('rent_income','other_income') then p.amount when p.account_class = 'operating_expense' then -p.amount else 0 end)
          filter (where p.month >= $2::date and p.month < $3::date), 0) * 12.0 / $4::int noi_p,
        coalesce(sum(p.amount) filter (where p.account_class in ('rent_income','other_income') and p.month >= $2::date and p.month < $3::date), 0) * 12.0 / $4::int rev_p,
        coalesce(sum(p.amount) filter (where p.account_class = 'operating_expense' and p.month >= $2::date and p.month < $3::date), 0) * 12.0 / $4::int opex_p,
        coalesce(sum(p.amount) filter (where p.account_class = 'debt_interest' and p.month >= $2::date and p.month < $3::date), 0) * 12.0 / $4::int interest_p,
        coalesce(sum(p.amount) filter (where p.account_class = 'debt_principal' and p.month >= $2::date and p.month < $3::date), 0) * 12.0 / $4::int principal_p,
        coalesce(sum(p.amount) filter (where p.account_class = 'owner_distribution' and p.month >= $2::date and p.month < $3::date), 0) * 12.0 / $4::int dist_p,
        coalesce(sum(p.amount) filter (where p.account_class = 'owner_contribution'), 0) contributions,
        coalesce(sum(p.amount) filter (where p.account_class = 'owner_distribution'), 0) distributions,
        coalesce(sum(p.amount) filter (where p.expense_group in ('repairs_and_maintenance','unit_turns') and p.month >= date_trunc('month', current_date) - interval '24 months' and p.month < date_trunc('month', current_date)), 0) repair_spend_24m
      from gold.pnl_monthly p group by 1),
    gl as (
      select g.property_id,
        coalesce(sum(g.debit - g.credit) filter (where m.role = 'capital_asset'), 0) gl_basis,
        coalesce(sum(g.credit - g.debit) filter (where m.role = 'loan'), 0) gl_loan_proceeds
      from silver.gl_lines g join silver.accounts a using (account_id)
      join app.account_mapping m on m.org_id = a.org_id and m.account_number = a.number
      where m.role in ('capital_asset', 'loan') group by 1)
    select pr.property_id, pr.property_name name, pr.street, pr.city, pr.state, pr.zip, pr.property_type type, pr.portfolio_name entity,
      pr.unit_count units, pr.sqft, pr.year_built,
      (select count(*)::int from silver.units u where u.property_id = pr.property_id and u.is_occupied) occupied,
      (select round(avg(u.rent)) from silver.units u where u.property_id = pr.property_id and u.is_occupied) avg_rent,
      i.acquired_on::text, i.purchase_price, i.cap_rate, i.appraised_value, i.appraised_on::text, i.loan_balance, i.loan_balance_as_of::text,
      i.loan_type, i.prepay_ends_on::text, i.prepay_terms, i.market_rate, i.notes, i.cash_invested, i.annual_depreciation,
      coalesce(f.noi_p, 0) noi_p, coalesce(f.rev_p, 0) rev_p, coalesce(f.opex_p, 0) opex_p, coalesce(f.interest_p, 0) interest_p, coalesce(f.principal_p, 0) principal_p, coalesce(f.dist_p, 0) dist_p,
      coalesce(f.noi_t12, 0) noi_t12, coalesce(f.noi_run, 0) noi_run, coalesce(f.rev_t12, 0) rev_t12, coalesce(f.opex_t12, 0) opex_t12,
      coalesce(f.interest_t12, 0) interest_t12, coalesce(f.principal_t12, 0) principal_t12, coalesce(f.dist_t12, 0) dist_t12,
      coalesce(f.tax_t3, 0) tax_t3, coalesce(f.tax_est_annual, 0) tax_est_annual, coalesce(f.contributions, 0) contributions, coalesce(f.distributions, 0) distributions,
      coalesce(f.repair_spend_24m, 0) repair_spend_24m, coalesce(g.gl_basis, 0) gl_basis, coalesce(g.gl_loan_proceeds, 0) gl_loan_proceeds,
      l.lender, l.interest_rate rate, l.maturity_date::text maturity
    from silver.properties pr
    left join app.property_inputs i using (property_id)
    left join fin f using (property_id) left join gl g using (property_id)
    left join silver.loans l using (property_id)
    where ${inScope("pr.property_id")} order by pr.property_name`, [ids, period.from, period.to, Math.max(period.months, 1)]);

  const props: PropertyView[] = base.map((r) => {
    const b = r as unknown as PropertyView;
    // Stabilised NOI: the last three closed months, annualised, less property tax that has not been posted yet.
    const taxGap = Math.max(0, b.tax_est_annual - b.tax_t3 * 4);
    const stab = b.noi_run - taxGap;
    const lowCap = b.cap_rate ?? settings.cap_rate_high, highCap = b.cap_rate ?? settings.cap_rate_low;
    const value_low = stab > 0 ? stab / (lowCap / 100) : 0, value_high = stab > 0 ? stab / (highCap / 100) : 0;
    const midCap = b.cap_rate ?? (settings.cap_rate_low + settings.cap_rate_high) / 2;
    const estMid = stab > 0 ? stab / (midCap / 100) : 0;
    const value_mid = b.appraised_value ?? estMid;
    const basis = b.appraised_value ? `appraisal${b.appraised_on ? ` (${b.appraised_on.slice(0, 10)})` : ""}` : b.cap_rate ? `${b.cap_rate}% cap rate (yours)` : `${settings.cap_rate_low}–${settings.cap_rate_high}% cap range`;
    const debt_service = b.interest_t12 + b.principal_t12;
    const basisUsed = b.purchase_price ?? (b.gl_basis > 0 ? b.gl_basis : null);
    return {
      ...b, stab_noi: stab, debt_service, value_low: b.appraised_value ?? value_low, value_mid, value_high: b.appraised_value ?? value_high, value_basis: basis,
      ltv: b.loan_balance !== null && value_mid > 0 ? (100 * b.loan_balance) / value_mid : null,
      dscr: debt_service > 0 ? stab / debt_service : null,
      basis_used: basisUsed,
    };
  });
  return { props, settings };
}

/** Annual loan constant (payments per dollar borrowed per year) for a 30-year amortisation. */
export const loanConstant = (ratePct: number) => {
  const r = ratePct / 100 / 12;
  return r === 0 ? 1 / 30 : (12 * r) / (1 - Math.pow(1 + r, -360));
};

export type EntityView = {
  entity: string; buildings: number; units: number; occupied: number; lender: string | null; rate: number | null; maturity: string | null;
  stab_noi: number; debt_service: number; noi_t12: number; interest_t12: number; contributions: number; distributions: number;
  value_low: number; value_mid: number; value_high: number; value_basis: string;
  loan_balance: number | null; balance_source: "entered" | "implied from interest paid" | null;
  prepay_ends_on: string | null; market_rate: number | null;
  ltv: number | null; dscr: number | null;
};

/** Debt is held by the owner entity (one loan can cover several buildings), so debt measures are rolled up to the entity. */
export function entityRollups(props: PropertyView[]): EntityView[] {
  const groups = new Map<string, PropertyView[]>();
  for (const p of props) groups.set(p.entity ?? p.name, [...(groups.get(p.entity ?? p.name) ?? []), p]);
  return [...groups.entries()].map(([entity, ps]) => {
    const sum = (f: (p: PropertyView) => number) => ps.reduce((t, p) => t + f(p), 0);
    const loanP = ps.find((p) => p.lender !== null);
    const rate = loanP?.rate ?? null;
    const entered = ps.filter((p) => p.loan_balance !== null);
    const interest = sum((p) => p.interest_t12);
    let balance: number | null = null, source: EntityView["balance_source"] = null;
    if (entered.length) { balance = entered.reduce((t, p) => t + (p.loan_balance as number), 0); source = "entered"; }
    else if (rate && interest > 0) { balance = interest / (rate / 100); source = "implied from interest paid"; }
    const value_mid = sum((p) => p.value_mid), stab = sum((p) => p.stab_noi), ds = sum((p) => p.debt_service);
    const contributions = sum((p) => p.contributions), distributions = sum((p) => p.distributions);
    return {
      entity, buildings: ps.length, units: sum((p) => p.units), occupied: sum((p) => p.occupied), lender: loanP?.lender ?? null, rate, maturity: loanP?.maturity ?? null,
      stab_noi: stab, debt_service: ds, noi_t12: sum((p) => p.noi_t12), interest_t12: interest, contributions, distributions,
      value_low: sum((p) => p.value_low), value_mid, value_high: sum((p) => p.value_high), value_basis: ps[0].value_basis,
      loan_balance: balance, balance_source: source,
      prepay_ends_on: ps.map((p) => p.prepay_ends_on).find((v) => v) ?? null, market_rate: ps.map((p) => p.market_rate).find((v) => v !== null) ?? null,
      ltv: balance !== null && value_mid > 0 ? (100 * balance) / value_mid : null, dscr: ds > 0 ? stab / ds : null,
    };
  });
}

export type RefiRow = {
  name: string; lender: string | null; rate: number | null; maturity: string | null; months_to_maturity: number | null;
  prepay: string; balance: number | null; balance_note: string; market_rate: number | null; dscr: number | null; ltv: number | null;
  max_loan: number | null; cash_out: number | null; annual_saving: number | null; verdict: string; missing: string[];
};

export function refiScreen(entities: EntityView[], s: Settings): RefiRow[] {
  const today = new Date();
  return entities.filter((e) => e.lender !== null).map((e) => {
    const missing: string[] = [];
    const months = e.maturity ? Math.round((new Date(e.maturity).getTime() - today.getTime()) / (30.44 * 86400000)) : null;
    let prepay = "Not entered";
    if (e.prepay_ends_on) prepay = new Date(e.prepay_ends_on) <= today ? `Open since ${e.prepay_ends_on.slice(0, 10)}` : `Locked until ${e.prepay_ends_on.slice(0, 10)}`;
    else missing.push("prepayment end date");
    const market = e.market_rate ?? s.market_rate;
    if (market === null) missing.push("today's refinance rate");
    let maxLoan: number | null = null, cashOut: number | null = null, saving: number | null = null;
    if (market !== null && e.stab_noi > 0 && e.value_mid > 0) {
      maxLoan = Math.min((s.target_ltv / 100) * e.value_mid, e.stab_noi / s.target_dscr / loanConstant(market));
      if (e.loan_balance !== null) cashOut = maxLoan - e.loan_balance;
    }
    if (market !== null && e.rate !== null && e.loan_balance !== null) saving = ((e.rate - market) / 100) * e.loan_balance;
    const open = e.prepay_ends_on ? new Date(e.prepay_ends_on) <= today : null;
    let verdict = missing.length ? `Enter ${missing.join(" and ")} to assess` : "";
    if (!verdict) {
      if (open === false) verdict = `Wait: prepayment locked until ${e.prepay_ends_on!.slice(0, 10)}`;
      else if ((saving ?? 0) >= 5000 || (cashOut ?? 0) >= 50000) verdict = "Worth pricing a refinance";
      else if (months !== null && months <= 18) verdict = "Maturity is near: start refinance talks";
      else verdict = "No clear case yet";
    } else if (months !== null && months <= 18) verdict += `. Matures in ${months} months`;
    return { name: e.entity, lender: e.lender, rate: e.rate, maturity: e.maturity, months_to_maturity: months, prepay, balance: e.loan_balance, balance_note: e.balance_source ?? "not entered",
      market_rate: market, dscr: e.dscr, ltv: e.ltv, max_loan: maxLoan, cash_out: cashOut, annual_saving: saving, verdict, missing };
  });
}

export type AhsapRow = { name: string; units: number; unitTest: string; rehab: string; tax: number; taxShare: number | null; avgRent: number | null; verdict: string };

/** A first screen for Cook County's Affordable Housing Special Assessment Program (AHSAP). Not an eligibility ruling. */
export function ahsapScreen(props: PropertyView[]): AhsapRow[] {
  return props.map((p) => {
    const unitOk = p.units >= 7;
    const perUnitSpend = p.units ? p.repair_spend_24m / p.units : 0;
    const rehab = perUnitSpend >= 4000 ? `Yes: $${Math.round(perUnitSpend).toLocaleString("en-US")} per unit repairs and turns in 24 months` : p.gl_basis > 0 ? "Capital spend booked" : `Little evidence: $${Math.round(perUnitSpend).toLocaleString("en-US")} per unit in 24 months`;
    const tax = p.tax_est_annual;
    const verdict = !unitOk ? "Not eligible: under 7 units" : perUnitSpend >= 4000 || p.gl_basis > 0 ? "Explore: size and recent rehab fit" : "Check: size fits, rehab since 2015 unclear";
    return { name: p.name, units: p.units, unitTest: unitOk ? "7 or more units" : "Under 7 units", rehab, tax, taxShare: p.rev_t12 > 0 ? (100 * tax) / p.rev_t12 : null, avgRent: p.avg_rent, verdict };
  });
}
