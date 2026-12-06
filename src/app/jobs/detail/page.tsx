import { notFound } from "next/navigation";
import { Breadcrumb, Callout, Card, DataTable, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { jobByKey } from "@/lib/metrics/jobs";
import { nameJob } from "../actions";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");

export default async function JobDetail({ searchParams }: { searchParams: Promise<{ key?: string }> }) {
  const { key = "" } = await searchParams;
  const { job, lines } = await jobByKey(key);
  if (!job) notFound();
  return (
    <>
      <Breadcrumb items={[{ label: "Jobs", href: "/jobs" }, { label: job.title }]} />
      <div className="page-head"><h1>{job.title}</h1></div>
      <p className="sub">{job.kind}{job.property_name ? ` · ${job.property_name}` : ""}{job.from_date ? ` · ${job.from_date}` : ""}{job.to_date && job.to_date !== job.from_date ? ` to ${job.to_date}` : ""}</p>
      <div className="tiles">
        <Tile label="Total" value={usd(job.total)} note={`${job.bills} bill lines`} />
        <Tile label="Still unpaid" value={usd(job.unpaid)} status={job.unpaid > 0 ? "warning" : "good"} />
        {job.days !== null && <Tile label="Days to turn" value={String(job.days)} note={job.target_days ? `Target ${job.target_days}` : undefined} status={job.target_days && job.days > job.target_days ? "warning" : "good"} />}
        {job.reported_billed !== null && <Tile label="AppFolio's total billed" value={usd(job.reported_billed)} note="From the unit-turn report" />}
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="Name this job" desc="Saved in your local database, not the repository. Leave the name blank to go back to the automatic one.">
          <form action={nameJob} className="form-grid">
            <input type="hidden" name="key" value={job.job_key} />
            <label className="field"><span>Name</span><input name="name" defaultValue={job.is_named ? job.title : ""} placeholder="e.g. Replaced windows" /></label>
            <label className="field"><span>Type</span>
              <select name="type" defaultValue={job.job_type}>
                <option value="capital">Capital</option><option value="repair">Repair</option><option value="turn">Unit turn</option><option value="other">Other</option>
              </select></label>
            <div><button type="submit" className="btn">Save</button></div>
          </form>
        </Card>
        <Card title="Bills in this job" desc="Every bill line behind the total.">
          <DataTable rows={lines} columns={[
            { key: "bill_date", label: "Billed" }, { key: "payee_name", label: "Vendor" }, { key: "account_name", label: "Account" }, { key: "approval_status", label: "Approval" },
            { key: "paid", label: "Paid", numeric: true, format: usd }, { key: "unpaid", label: "Unpaid", numeric: true, format: usd }]} />
        </Card>
      </div>
      {job.kind === "Suggested" && <Callout><b>A suggestion, not a fact.</b> These bills share a building, account, vendor and month. If they are separate small jobs, leave it unnamed.</Callout>}
    </>
  );
}
