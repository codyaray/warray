import { notFound, redirect } from "next/navigation";
import { Breadcrumb, Card, DataTable, ScopeNote } from "@/components/ui";
import { can } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { fmt } from "@/lib/format";
import { byBuilding, DRILLS, validX, type DrillColumn } from "@/lib/metrics/drill";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const table = (c: DrillColumn) => ({
  key: c.key,
  label: c.label,
  numeric: !!c.fmt,
  format: c.fmt ? (v: number | null) => fmt(v, c.fmt!) : (v: string | null) => v ?? "",
});

/** Where a bar lands: what it is made of, by building and then line by line. */
export default async function DrillPage({ params, searchParams }: { params: Promise<{ chart: string }>; searchParams: Promise<{ x?: string; e?: string }> }) {
  const session = await requireSession();
  const { chart } = await params;
  const { x = "", e } = await searchParams;
  const source = Object.hasOwn(DRILLS, chart) ? DRILLS[chart] : undefined;
  if (!source || !validX(source, x)) notFound();
  if (!source.permissions.some((p) => can(session.roles, p))) redirect("/no-access");

  const scope = await getScope(e);
  const rows = await source.rows(x, scope.ids);
  const [first, ...rest] = source.columns;
  const sums = rest.filter((c) => c.sum);
  const summary = byBuilding(source.columns, rows);
  const title = source.title(x);
  return (
    <>
      <Breadcrumb items={[source.back, { label: title }]} />
      <div className="page-head"><h1>{title}</h1></div>
      <p className="sub">{source.note}</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="By building">
          <DataTable rows={summary} rowId={(r) => r.rowid as string | undefined} columns={[table(first), ...sums.map(table)]} />
        </Card>
        <Card title="What makes it up">
          <DataTable rows={rows} rowHref={source.rowHref} columns={source.columns.map(table)} />
        </Card>
      </div>
    </>
  );
}
