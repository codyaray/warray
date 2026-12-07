// What an account in an organization's chart can be used for. The mapping itself is data (app.account_mapping, edited at
// /settings/accounts); these are the fixed definitions, and the same lists as the table's checks.

export const ACCOUNT_ROLES = {
  rent_income: "Rent income",
  parking_income: "Parking income",
  operating_cash: "Operating cash",
  deposit_cash: "Security-deposit cash",
  reserve_cash: "Reserve cash",
  deposit_liability: "Security deposits held",
  interest: "Mortgage interest",
  principal: "Mortgage principal",
  escrow: "Lender escrow",
  capital_asset: "Capital asset (building cost)",
  capital_other: "Other capital account (cash movements only)",
  loan: "Mortgage loan",
  card_payable: "Management company card payable",
} as const;
export type AccountRole = keyof typeof ACCOUNT_ROLES;

export const GROUP_LABELS: Record<string, string> = {
  repairs_and_maintenance: "Repairs & maintenance",
  unit_turns: "Unit turns",
  utilities: "Utilities",
  insurance_and_taxes: "Insurance & property tax",
  management_and_leasing: "Management & leasing",
  professional_and_admin: "Professional & admin",
  other_operating: "Other operating",
};

export const isAccountRole = (v: unknown): v is AccountRole => typeof v === "string" && Object.hasOwn(ACCOUNT_ROLES, v);
export const isExpenseGroup = (v: unknown): v is string => typeof v === "string" && Object.hasOwn(GROUP_LABELS, v);

export type Suggestion = { role: AccountRole | null; group: string | null };

type Rule<T> = [T, RegExp, RegExp?]; // what, name matches, unless the name also matches

const DEBT: Rule<AccountRole>[] = [
  ["escrow", /\b(escrow|impound)/],
  ["interest", /(mortgage|loan|note).*\binterest\b|\binterest\b.*(mortgage|loan|note)/, /income|earned/],
  ["principal", /(mortgage|loan|note).*\bprincipal\b|\bprincipal\b.*(mortgage|loan|note)/],
];

const ROLE_RULES: Record<string, Rule<AccountRole>[]> = {
  Income: [
    ["parking_income", /\b(parking|garage)/],
    ["rent_income", /\brent(s|al income)?\b/, /\b(late|pet|storage|laundry|concession|fee|prepaid|equipment|credit|loss)/],
  ],
  Cash: [
    ["deposit_cash", /deposit/, /undeposited/],
    ["reserve_cash", /reserve/],
    ["operating_cash", /operating/],
  ],
  Liability: [
    ["deposit_liability", /(security|tenant|damage) deposit/],
    ["card_payable", /credit card|\bcard\b.*payable|due to .*(management|manager|card)/],
    ...DEBT,
    ["loan", /mortgage|\bloan\b|note payable/],
  ],
  Asset: [
    ...DEBT,
    ["capital_asset", /\bbuilding|improvement|\bland\b|capital/, /depreciation|amorti[sz]ation/],
  ],
  Expense: DEBT,
  "Other Expense": DEBT,
};
ROLE_RULES["Other Income"] = ROLE_RULES.Income;

// First match wins, so "electrical work" and "water heater" are repairs before they are utilities.
const GROUP_RULES: Rule<string>[] = [
  ["unit_turns", /\bturn(s|over)?\b|make[- ]?ready/],
  ["insurance_and_taxes", /insurance|(property|real estate) tax/],
  ["management_and_leasing", /management|leasing|commission|advertis|marketing|screening/],
  ["repairs_and_maintenance", /repair|maint|electrical|\bwork\b|heater|boiler|plumb|hvac|paint|clean|janitor|landscap|snow|pest|extermina|roof|appliance|carpet|floor|supplies|elevator|lock|labor/],
  ["utilities", /water|sewer|electric|\bgas\b|utilit|garbage|trash|recycl|internet|telephone|cable/],
  ["professional_and_admin", /legal|attorney|accounting|professional|office|admin|bank (fee|charge)|software|permit|license/],
];

const first = <T>(rules: Rule<T>[], name: string): T | null =>
  rules.find(([, match, unless]) => match.test(name) && !unless?.test(name))?.[0] ?? null;

/** A guess from the account's name and AppFolio type. Shown to an admin to accept, never applied by itself. */
export function suggest(account: { name: string | null; appfolio_type: string | null }): Suggestion {
  const name = (account.name ?? "").toLowerCase();
  const type = account.appfolio_type ?? "";
  const role = Object.hasOwn(ROLE_RULES, type) ? first(ROLE_RULES[type], name) : null;
  return { role, group: type === "Expense" && role === null ? first(GROUP_RULES, name) : null };
}

export type ChartAccount = { number: string | null; name: string | null; appfolio_type: string | null; role: AccountRole | null; expense_group: string | null };

/**
 * Suggestions worth showing: only for accounts with nothing mapped, and a role only while no account holds it, so a
 * chart that is already mapped is not offered second accounts that would change its figures.
 */
export function suggestionsFor(chart: ChartAccount[]): (ChartAccount & { number: string; suggestion: Suggestion })[] {
  const held = new Set(chart.map((a) => a.role));
  return chart.flatMap((a) => {
    if (!a.number || a.role || a.expense_group) return [];
    const s = suggest(a);
    const role = s.role && !held.has(s.role) ? s.role : null;
    return role || s.group ? [{ ...a, number: a.number, suggestion: { role, group: s.group } }] : [];
  });
}
