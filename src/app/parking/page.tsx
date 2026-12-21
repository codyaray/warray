import Link from "next/link";
import { MissingAccounts } from "@/components/MissingAccounts";
import { requirePermission } from "@/lib/auth/session";
import { Chart } from "@/components/Chart";
import { Callout, Card, DataTable, ScopeNote, Tile } from "@/components/ui";
import { fmt } from "@/lib/format";
import { accountText } from "@/lib/metrics/accounts";
import { parkingIncome, parkingUnits, rentableByType, rentableItems } from "@/lib/metrics/parking";
import { rentRollUnits } from "@/lib/metrics/rent-roll";
import { getPeriod } from "@/lib/period-server";
import { getScope } from "@/lib/scope";

export const dynamic = "force-dynamic";

const usd = (v: number) => fmt(v, "usd");
const pct = (v: number) => fmt(v, "pct");

export default async function ParkingPage() {
  await requirePermission("rent.read");
  const scope = await getScope();
  const period = await getPeriod();
  const [groups, items, income, units, incomeAccount, rollUnits] = await Promise.all([rentableByType(scope.ids), rentableItems(scope.ids), parkingIncome(scope.ids), parkingUnits(scope.ids), accountText("parking_income", "the parking income account"), rentRollUnits(scope.ids)]);
  const rentInPlace = rollUnits.reduce((s, u) => s + u.current_rent, 0);
  const total = groups.reduce((s, g) => s + g.items, 0);
  const rented = groups.reduce((s, g) => s + g.rented, 0);
  const rentedMonthly = groups.reduce((s, g) => s + g.rented_monthly, 0);
  const vacantAsking = groups.reduce((s, g) => s + g.vacant_asking, 0);
  const inPeriod = income.filter((r) => (r.month as string) >= period.from.slice(0, 7) && (r.month as string) < period.to.slice(0, 7));
  const periodIncome = inPeriod.reduce((s, r) => s + (Number(r.income) || 0), 0);
  const table = groups.map((g) => ({ ...g, rate: g.items ? (g.rented / g.items) * 100 : null }));
  return (
    <>
      <div className="page-head"><h1>Parking and add-ons</h1></div>
      <p className="sub">Parking spots, garages and storage that AppFolio rents separately from the apartment (&quot;rentable items&quot;).</p>
      <p className="sub"><Link href="/rent-roll">Rent roll and contractual revenue</Link> adds these items to the rent on every unit.</p>
      <ScopeNote label={scope.label} isAll={scope.isAll} />
      <MissingAccounts needs={["parking_income"]} />
      <div className="tiles" style={{ marginTop: 8 }}>
        <Tile label="Rentable items" value={fmt(total, "num")} note={`${rented} rented, ${total - rented} available`} />
        <Tile label="Rented" value={total ? pct((rented / total) * 100) : "n/a"} note="Share of items with someone renting them" />
        <Tile label="Listed rent, rented items" value={usd(rentedMonthly)} note="Per month, at the item's listed price" />
        <Tile label="Asking rent, unrented" value={usd(vacantAsking)} note="Per month if all were rented at the listed price" status={vacantAsking > 0 ? "warning" : "good"} />
        <Tile label="Contractual recurring revenue" value={usd(rentInPlace + rentedMonthly)} note="Rent in place plus rented items, per month" href="/rent-roll" />
        <Tile label={`Parking income, ${period.id === "t12" ? "last 12 months" : period.id === "t3" ? "last 3 months" : period.label}`} value={usd(periodIncome)} note={`Posted to ${incomeAccount} in the ledger`} />
      </div>
      <div className="cards" style={{ marginTop: 8 }}>
        <Card title="Parking income by month" desc={`What the ledger posted to ${incomeAccount}. Compare with the listed rent of rented items above.`}>
          <Chart drill="/drill/parking?x={x}" data={income} x="month" fmt="usd" series={[{ key: "income", label: "Parking income", kind: "bar" }]} />
        </Card>
        <Card title="By building and type" desc="Items that are free (priced $0) count as rented when assigned but add nothing to rent.">
          <DataTable rows={table} columns={[
            { key: "property_name", label: "Building" }, { key: "item_type", label: "Type" }, { key: "items", label: "Items", numeric: true }, { key: "rented", label: "Rented", numeric: true },
            { key: "rate", label: "Rented %", numeric: true, format: (v: number | null) => (v === null ? "" : pct(v)) }, { key: "priced", label: "Priced", numeric: true },
            { key: "rented_monthly", label: "Rent / mo", numeric: true, format: usd }, { key: "vacant_asking", label: "Unrented asking / mo", numeric: true, format: usd }]} />
        </Card>
        <Card title="Every item" desc="Search by building, type or item name.">
          <DataTable rows={items} columns={[
            { key: "property_name", label: "Building" }, { key: "item_name", label: "Item" }, { key: "item_type", label: "Type" },
            { key: "monthly_amount", label: "Price / mo", numeric: true, format: usd }, { key: "is_rented", label: "Status", format: (v: boolean) => (v ? "Rented" : "Available") },
            { key: "unit_name", label: "Rented by unit", format: (v: string | null) => v ?? "" }, { key: "start_date", label: "Since", format: (v: string | null) => v ?? "" }]} />
        </Card>
        <Card title="Spaces held as units" desc="When someone outside the building rents a space, AppFolio needs a unit for it. These are not apartments, so they are left out of building unit counts, but their rent is still rent.">
          <DataTable plain rows={units} columns={[
            { key: "property_name", label: "Building" }, { key: "unit_name", label: "Space" }, { key: "is_occupied", label: "Status", format: (v: boolean) => (v ? "Rented" : "Vacant") },
            { key: "rent", label: "Rent", numeric: true, format: (v: number | null) => (v === null ? "" : usd(v)) }, { key: "market_rent", label: "Market rent", numeric: true, format: (v: number | null) => (v === null ? "" : usd(v)) }]} />
        </Card>
      </div>
      <Callout><b>Check the numbers against each other.</b> Listed rent of rented items and the ledger&apos;s Parking income should be close. A gap means items are rented at a different price than listed, rented but not charged, or charged to a different account.</Callout>
    </>
  );
}
