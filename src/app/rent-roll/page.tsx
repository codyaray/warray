import Link from "next/link";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { requirePermission } from "@/lib/auth/session";
import { fmt } from "@/lib/format";
import { addOnsByType, rentRollUnits, rollUp, totalOf, unpricedAddOns } from "@/lib/metrics/rent-roll";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");

export default async function RentRollPage() {
  await requirePermission("rent.read");
  const scope = await getScope();
  const [units, addOns, unpriced] = await Promise.all([rentRollUnits(scope.ids), addOnsByType(scope.ids), unpricedAddOns(scope.ids)]);
  const props = rollUp(units, addOns);
  const t = totalOf(props);
  const rentedAddOns = addOns.reduce((s, a) => s + a.rented, 0);
  return (
    <>
      <div className="page-head"><h1>Rent roll and contractual revenue</h1></div>
      <p className="sub">Every unit, vacant ones included, plus parking, garages and storage rented separately (<Link href="/parking">Parking and add-ons</Link>). AppFolio&apos;s own rent roll leaves the add-ons out.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <div className="tiles" style={{ marginTop: 8 }}>
        <Tile label="Rent in place" value={usd(t.current_rent)} note={`Per month, ${t.units - t.vacant} occupied units`} />
        <Tile label="Rented add-ons" value={usd(t.addons)} note={`Per month, ${rentedAddOns} rented items`} />
        <Tile label="Contractual recurring revenue" value={usd(t.contractual)} note="Rent in place plus rented add-ons, per month" />
        <Tile label="Same, if every unit rented at market" value={usd(t.market_equivalent)} note={`Market rent of all ${t.units} units (${t.vacant} vacant) plus add-ons`} />
      </div>
      {unpriced.length > 0 && (
        <Callout><b>The total is low until {unpriced.length} rented add-on{unpriced.length === 1 ? " has" : "s have"} a price.</b> They are rented but AppFolio lists no amount (or $0), so they add nothing above. Check them in AppFolio; see the list below.</Callout>
      )}
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="By building" desc="Current rent is $0 on a vacant unit; market rent is every unit at its market rent. Contractual is rent in place plus add-ons.">
          <DataTable plain rows={[...props, t]} rowId={(r) => (r.property_id === 0 ? "grand-total" : String(r.property_id))} columns={[
            { key: "property_name", label: "Building" }, { key: "units", label: "Units", numeric: true }, { key: "vacant", label: "Vacant", numeric: true },
            { key: "current_rent", label: "Current rent", numeric: true, format: usd }, { key: "market_rent", label: "Market rent", numeric: true, format: usd },
            { key: "addons", label: "Add-ons", numeric: true, format: usd }, { key: "contractual", label: "Contractual", numeric: true, format: usd },
            { key: "market_equivalent", label: "At market", numeric: true, format: usd }]} />
        </Card>
        <Card title="Add-ons by building and type" desc="Rented items only. Priced counts those with an amount above $0.">
          <DataTable plain rows={addOns} columns={[
            { key: "property_name", label: "Building" }, { key: "item_type", label: "Type" }, { key: "rented", label: "Rented", numeric: true },
            { key: "priced", label: "Priced", numeric: true }, { key: "monthly", label: "Rent / mo", numeric: true, format: usd }]} />
        </Card>
        <Card title="Rented add-ons with no price" desc="Check each in AppFolio: either it is free, or the price is missing and the total above is too low.">
          <DataTable rows={unpriced} columns={[
            { key: "property_name", label: "Building" }, { key: "item_name", label: "Item" }, { key: "item_type", label: "Type" },
            { key: "unit_name", label: "Rented by unit", format: (v: string | null) => v ?? "" }]} />
        </Card>
        <Card title="Every unit" desc="Search by building, unit or status. Vacant units show no current rent and their market rent.">
          <DataTable rows={units} columns={[
            { key: "property_name", label: "Building" }, { key: "unit_name", label: "Unit" }, { key: "status", label: "Status" },
            { key: "current_rent", label: "Current rent", numeric: true, format: usd }, { key: "market_rent", label: "Market rent", numeric: true, format: usd }]} />
        </Card>
      </div>
    </>
  );
}
