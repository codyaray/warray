"use server";

import { revalidatePath } from "next/cache";
import { write } from "@/lib/db-write";

const NUM_FIELDS = ["purchase_price", "cap_rate", "appraised_value", "loan_balance", "market_rate", "cash_invested", "annual_depreciation"] as const;
const DATE_FIELDS = ["acquired_on", "appraised_on", "loan_balance_as_of", "prepay_ends_on"] as const;
const TEXT_FIELDS = ["loan_type", "prepay_terms", "notes"] as const;

function num(v: FormDataEntryValue | null): number | null {
  const s = String(v ?? "").replace(/[$,%\s]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
function date(v: FormDataEntryValue | null): string | null {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}
function text(v: FormDataEntryValue | null): string | null {
  const s = String(v ?? "").trim().slice(0, 500);
  return s || null;
}

/** Save the hand-entered property inputs and the default assumptions. */
export async function saveInputs(formData: FormData) {
  await write("investments.write", async (db) => {
    const ids = String(formData.get("ids") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
    for (const id of ids) {
      const v: Record<string, unknown> = {};
      for (const f of NUM_FIELDS) v[f] = num(formData.get(`${id}__${f}`));
      for (const f of DATE_FIELDS) v[f] = date(formData.get(`${id}__${f}`));
      for (const f of TEXT_FIELDS) v[f] = text(formData.get(`${id}__${f}`));
      await db.query(
        `insert into app.property_inputs (property_id, acquired_on, purchase_price, cap_rate, appraised_value, appraised_on, loan_balance, loan_balance_as_of, loan_type, prepay_ends_on, prepay_terms, market_rate, notes, cash_invested, annual_depreciation, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, now())
         on conflict (org_id, property_id) do update set acquired_on=$2, purchase_price=$3, cap_rate=$4, appraised_value=$5, appraised_on=$6, loan_balance=$7,
           loan_balance_as_of=$8, loan_type=$9, prepay_ends_on=$10, prepay_terms=$11, market_rate=$12, notes=$13, cash_invested=$14, annual_depreciation=$15, updated_at=now()`,
        [id, v.acquired_on, v.purchase_price, v.cap_rate, v.appraised_value, v.appraised_on, v.loan_balance, v.loan_balance_as_of, v.loan_type, v.prepay_ends_on, v.prepay_terms, v.market_rate, v.notes, v.cash_invested, v.annual_depreciation],
      );
    }
    // Every setting the form sends; only keys that already exist are updated.
    for (const [name, raw] of formData.entries()) {
      if (!name.startsWith("setting__")) continue;
      await db.query("update app.settings set value = $2 where key = $1", [name.slice("setting__".length), num(raw)]);
    }
  });
  revalidatePath("/portfolio", "layout");
  revalidatePath("/inputs");
  revalidatePath("/cash-flow");
  revalidatePath("/dashboard/asset-manager", "layout");
}
