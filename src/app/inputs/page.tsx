import { requirePermission } from "@/lib/auth/session";
import { Callout, Card } from "@/components/ui";
import { query } from "@/lib/db";
import { portfolioData } from "@/lib/metrics/portfolio";
import { saveInputs } from "./actions";

export const dynamic = "force-dynamic";

const F = ({ id, name, label, value, type = "text", step, hint }: { id: number; name: string; label: string; value: string | number | null; type?: string; step?: string; hint?: string }) => (
  <label className="field">
    <span>{label}</span>
    <input name={`${id}__${name}`} type={type} step={step} defaultValue={value ?? ""} placeholder={hint} />
  </label>
);

export default async function InputsPage() {
  await requirePermission("investments.write");
  const { props, settings } = await portfolioData(null);
  const SHOWN = ["cap_rate_low", "cap_rate_high", "target_ltv", "target_dscr", "market_rate", "appreciation_rate", "land_share", "tax_rate"];
  const thresholds = (await query<{ key: string; value: number | null; note: string | null }>("select key, value, note from app.settings order by key")).filter((r) => !SHOWN.includes(r.key));
  return (
    <>
      <div className="page-head"><h1>Inputs</h1></div>
      <p className="sub">What AppFolio cannot tell us. These feed valuation, returns on equity, loan-to-value and the refinance screen. Leave a field blank if you do not know it: the pages say what is missing instead of guessing.</p>
      <form action={saveInputs}>
        <input type="hidden" name="ids" value={props.map((p) => p.property_id).join(",")} />
        <Card title="Assumptions" desc="Starting values come from published benchmarks. Change them to your own.">
          <div className="form-grid">
            <label className="field"><span>Cap rate, low (%)</span><input name="setting__cap_rate_low" defaultValue={settings.cap_rate_low} /></label>
            <label className="field"><span>Cap rate, high (%)</span><input name="setting__cap_rate_high" defaultValue={settings.cap_rate_high} /></label>
            <label className="field"><span>Target loan-to-value (%)</span><input name="setting__target_ltv" defaultValue={settings.target_ltv} /></label>
            <label className="field"><span>Target DSCR (×)</span><input name="setting__target_dscr" defaultValue={settings.target_dscr} /></label>
            <label className="field"><span>Today&apos;s refinance rate (%)</span><input name="setting__market_rate" defaultValue={settings.market_rate ?? ""} placeholder="e.g. a lender quote" /></label>
            <label className="field"><span>Assumed appreciation (% a year)</span><input name="setting__appreciation_rate" defaultValue={settings.appreciation_rate ?? ""} placeholder="blank = left out of returns" /></label>
            <label className="field"><span>Land share of purchase price (%)</span><input name="setting__land_share" defaultValue={settings.land_share ?? ""} placeholder="from the tax bill or accountant" /></label>
            <label className="field"><span>Owners&apos; marginal tax rate (%)</span><input name="setting__tax_rate" defaultValue={settings.tax_rate ?? ""} placeholder="blank = left out of returns" /></label>
          </div>
        </Card>
        <div style={{ marginTop: 8 }}>
          <Card title="Thresholds" desc="When a screen flags something (an expense increase, a repeat repair, a suggested job), these are the cut-offs.">
            <div className="form-grid">
              {thresholds.map((t) => (
                <label className="field" key={t.key}><span>{t.note ?? t.key}</span><input name={`setting__${t.key}`} defaultValue={t.value ?? ""} /></label>
              ))}
            </div>
          </Card>
        </div>
        {props.map((p) => (
          <div key={p.property_id} style={{ marginTop: 8 }}>
            <Card title={p.name} desc={`${p.street}, ${p.city} · ${p.units} units · ${p.entity ?? ""}`}>
              <div className="form-grid">
                <F id={p.property_id} name="acquired_on" label="Acquired on" type="date" value={p.acquired_on?.slice(0, 10) ?? null} />
                <F id={p.property_id} name="purchase_price" label="Purchase price ($)" value={p.purchase_price} hint={p.gl_basis > 0 ? `Ledger shows ${Math.round(p.gl_basis).toLocaleString("en-US")} of building cost` : undefined} />
                <F id={p.property_id} name="cash_invested" label="Cash invested by owners ($)" value={p.cash_invested} hint={p.contributions > 0 ? `blank = ledger contributions, ${Math.round(p.contributions).toLocaleString("en-US")}` : "down payment, closing and capital"} />
                <F id={p.property_id} name="annual_depreciation" label="Annual depreciation ($)" value={p.annual_depreciation} hint="from the tax return; blank = estimate" />
                <F id={p.property_id} name="appraised_value" label="Appraised or broker value ($)" value={p.appraised_value} />
                <F id={p.property_id} name="appraised_on" label="Valued on" type="date" value={p.appraised_on?.slice(0, 10) ?? null} />
                <F id={p.property_id} name="cap_rate" label="Cap rate for this building (%)" value={p.cap_rate} hint="blank = default range" />
                <F id={p.property_id} name="loan_balance" label="Loan balance ($)" value={p.loan_balance} hint={p.gl_loan_proceeds > 0 ? `Ledger booked ${Math.round(p.gl_loan_proceeds).toLocaleString("en-US")} of proceeds` : undefined} />
                <F id={p.property_id} name="loan_balance_as_of" label="Balance as of" type="date" value={p.loan_balance_as_of?.slice(0, 10) ?? null} />
                <F id={p.property_id} name="loan_type" label="Loan type" value={p.loan_type} hint="e.g. 5-yr fixed, IO" />
                <F id={p.property_id} name="prepay_ends_on" label="Prepayment penalty ends" type="date" value={p.prepay_ends_on?.slice(0, 10) ?? null} />
                <F id={p.property_id} name="prepay_terms" label="Prepayment terms" value={p.prepay_terms} hint="e.g. 3-2-1 step-down" />
                <F id={p.property_id} name="market_rate" label="Refinance rate for this loan (%)" value={p.market_rate} hint="blank = the assumption above" />
                <F id={p.property_id} name="notes" label="Notes" value={p.notes} />
              </div>
            </Card>
          </div>
        ))}
        <p style={{ margin: "12px 0" }}><button type="submit" className="btn">Save inputs</button></p>
      </form>
      <Callout><b>Local only.</b> These are stored in the local database table <code>app.property_inputs</code>, never in the code or the repository. There is no sign-in yet, so anyone who can open this page can change them.</Callout>
    </>
  );
}
