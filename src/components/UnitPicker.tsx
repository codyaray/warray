"use client";

import { useRouter } from "next/navigation";
import EntitySearch, { type SearchItem } from "@/components/EntitySearch";

/** Pick a unit to see its rent ledger. The unit is a query parameter on the ledger's Unit tab. */
export function UnitPicker({ units, selected }: { units: SearchItem[]; selected: string | null }) {
  const router = useRouter();
  return (
    <div style={{ maxWidth: 420, margin: "4px 0 12px" }}>
      <EntitySearch items={units} selectedId={selected} browse placeholder="Search a unit…" ariaLabel="Choose a unit"
        onSelect={(item) => router.push(item ? `/ledger/unit?unit=${encodeURIComponent(item.id)}` : "/ledger/unit")} emptyText="No unit matches" />
    </div>
  );
}
