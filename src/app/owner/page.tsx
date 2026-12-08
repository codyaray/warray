import { MissingAccounts } from "@/components/MissingAccounts";
import { Card, DataTable } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { coverStatus } from "@/lib/cover";
import { fmt } from "@/lib/format";
import { stage } from "@/lib/leasing-funnel";
import { ownerData, RECENT_DAYS } from "@/lib/metrics/owner";
import { latestTags, SECTIONS, unitComment, type Note, type Section } from "@/lib/owner";
import { getScope } from "@/lib/scope";
import { addNote, setNoteDone } from "./actions";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");
const cents = (v: number) => fmt(v, "usd2");
const text = (v: string | null) => v ?? "";
const WORD = { good: "OK", warning: "Watch", serious: "Low" } as const;

function Notes({ notes, section, canWrite }: { notes: Note[]; section: Section; canWrite: boolean }) {
  const mine = notes.filter((n) => n.section === section);
  if (!mine.length) return null;
  return (
    <ul className="watch" aria-label={`${SECTIONS[section]} notes`}>
      {mine.map((n) => (
        <li key={n.id}>
          <span>
            <b>{n.about}</b>: {n.done_on ? <s>{n.body}</s> : n.body}
            <span className="desc"> ({n.done_on ? `done ${n.done_on}` : `since ${n.written_on}`})</span>
          </span>
          {canWrite && (
            <form action={setNoteDone}>
              <input type="hidden" name="id" value={n.id} />
              <input type="hidden" name="done" value={n.done_on ? "0" : "1"} />
              <button type="submit" className="btn">{n.done_on ? "Reopen" : "Done"}</button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function OwnerPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const session = await requirePermission("owner.read");
  const canWrite = can(session.roles, "owner.write");
  const scope = await getScope((await searchParams).e);
  const d = await ownerData(scope.ids);
  const owed = d.delinquency.reduce((s, r) => s + r.amount_receivable, 0);
  const owedOld = d.delinquency.reduce((s, r) => s + r.d30_plus, 0);
  const asOf = d.delinquency.map((r) => r.as_of).sort()[0];
  const card = { marginTop: 8 };

  return (
    <>
      <div className="page-head"><h1>Owner view · {scope.label}</h1></div>
      <p className="sub">
        The partnership update, built from AppFolio. Ledger posted through {d.ledgerThrough ?? "never"}.
        Pick a property group, owner entity or building in the top bar.
      </p>
      <MissingAccounts needs={["operating_cash"]} />

      <div className="cards" style={card}>
        <Card title="Bank balances" desc="Operating cash on the books by owner entity, not the bank's own balance. Cover is what is left after unpaid bills ÷ a month of operating expenses and debt service (12-month average).">
          <DataTable plain rows={d.entities.map((e) => ({ ...e, state: coverStatus(e.cover) }))} columns={[
            { key: "entity", label: "Owner entity" }, { key: "operating", label: "Operating cash", numeric: true, format: usd },
            { key: "unpaid_bills", label: "Unpaid bills", numeric: true, format: usd }, { key: "after_bills", label: "After bills", numeric: true, format: usd },
            { key: "monthly_need", label: "A month costs", numeric: true, format: usd },
            { key: "cover", label: "Cover", numeric: true, format: (v: number | null) => (v === null ? "n/a" : `${v.toFixed(1)} mo`) },
            { key: "state", label: "Status", format: (v: keyof typeof WORD | undefined) => (v ? WORD[v] : "") }]} />
          <Notes notes={d.notes} section="cash" canWrite={canWrite} />
        </Card>
      </div>

      <div className="cards" style={card}>
        <Card title="Updates" desc="Written notes. They stay here until marked done.">
          <Notes notes={d.notes} section="updates" canWrite={canWrite} />
          {!d.notes.some((n) => n.section === "updates") && <p className="desc">No updates written.</p>}
          {canWrite && (
            <form action={addNote} className="form-grid" aria-label="Add a note">
              <label className="field"><span>About</span>
                <select name="about" required defaultValue="">
                  <option value="" disabled>Group, building or unit</option>
                  {d.targets.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>
              <label className="field"><span>Section</span>
                <select name="section">{Object.entries(SECTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </label>
              <label className="field"><span>Note</span><textarea name="body" required maxLength={2000} rows={2} /></label>
              <p><button type="submit" className="btn">Add note</button></p>
            </form>
          )}
        </Card>
      </div>

      <div className="cards" style={card}>
        <Card title="Delinquency" desc={asOf ? `${d.delinquency.length} owe ${usd(owed)}, ${usd(owedOld)} of it over 30 days. AppFolio's report as of ${asOf}.` : "Nobody owes anything in the last import."}>
          <DataTable itemLabel="residents" rows={d.delinquency.map((r) => ({ ...r, comment: unitComment(d.notes, "delinquency", r.unit_id) }))} columns={[
            { key: "property_name", label: "Building", format: text }, { key: "unit_name", label: "Unit", format: text }, { key: "tenant_name", label: "Resident", format: text },
            { key: "tenant_status", label: "Status", format: text }, { key: "amount_receivable", label: "Owes", numeric: true, format: cents },
            { key: "d30_plus", label: "Over 30 days", numeric: true, format: cents }, { key: "last_payment_on", label: "Last paid", format: text },
            { key: "tags", label: "Latest AppFolio tags", format: latestTags }, { key: "comment", label: "Comment" }]} />
          <Notes notes={d.notes} section="delinquency" canWrite={canWrite} />
        </Card>
      </div>

      <div className="cards" style={card}>
        <Card title="Leasing" desc="Units that are vacant, on notice, being evicted or have an open application, with how far each has got." href="/dashboard/leasing-agent/funnel" hrefLabel="Funnel">
          <DataTable itemLabel="units" rows={d.funnel.map((u) => ({ ...u, stage: stage(u), comment: unitComment(d.notes, "leasing", u.unit_id) }))} columns={[
            { key: "property_name", label: "Building" }, { key: "unit_name", label: "Unit" }, { key: "rent_roll_status", label: "Status" },
            { key: "days_vacant", label: "Days vacant", numeric: true, format: (v: number | null) => (v === null ? "" : String(v)) },
            { key: "advertised_rent", label: "Asking", numeric: true, format: usd }, { key: "stage", label: "Stage" },
            { key: "leads", label: "Leads", numeric: true }, { key: "showings", label: "Showings", numeric: true }, { key: "comment", label: "Comment" }]} />
          <Notes notes={d.notes} section="leasing" canWrite={canWrite} />
        </Card>
      </div>

      <div className="cards" style={card}>
        <Card title="Maintenance" desc={`Last ${RECENT_DAYS} days: ${d.work.opened} work orders opened, ${d.work.completed} completed. ${d.openWork.length} still open.`}>
          <DataTable itemLabel="work orders" rows={d.openWork.map((w) => ({ ...w }))} columns={[
            { key: "property_name", label: "Building", format: text }, { key: "unit_name", label: "Unit", format: text }, { key: "work", label: "Open work" },
            { key: "status", label: "Status" }, { key: "priority", label: "Priority", format: text },
            { key: "age", label: "Days open", numeric: true, format: (v: number | null) => (v === null ? "" : String(v)) }]} />
          <Notes notes={d.notes} section="maintenance" canWrite={canWrite} />
        </Card>
        <Card title="Largest bills" desc={`The ten largest bills dated in the last ${RECENT_DAYS} days.`}>
          <DataTable plain rows={d.bills.map((b) => ({ ...b }))} columns={[
            { key: "bill_date", label: "Date" }, { key: "property_name", label: "Building", format: text }, { key: "payee_name", label: "Paid to", format: text },
            { key: "account_name", label: "For", format: text }, { key: "amount", label: "Amount", numeric: true, format: cents }, { key: "unpaid", label: "Unpaid", numeric: true, format: cents }]} />
        </Card>
      </div>
    </>
  );
}
