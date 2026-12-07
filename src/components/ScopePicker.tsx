"use client";

import EntitySearch, { type SearchItem } from "@/components/EntitySearch";
import { useHeaderChoice } from "@/lib/hooks/useHeaderChoice";
import { SCOPE_COOKIE } from "@/lib/scope-cookie";

/** Search-and-pick scope for every dashboard: all properties, one portfolio, or one property. */
export function ScopePicker({ options, selectedId, defaultId }: { options: SearchItem[]; selectedId: string; defaultId: string }) {
  const { fromUrl, choose } = useHeaderChoice(SCOPE_COOKIE, "e");
  // A portfolio drill-down link carries no property group (`g:5`), the options do (`g:5@1`).
  const current = fromUrl ? (options.find((o) => o.id === fromUrl || o.id.startsWith(`${fromUrl}@`))?.id ?? selectedId) : selectedId;
  // Clearing the box returns to the default view.
  const onSelect = (item: SearchItem | null) => choose(item?.id ?? defaultId);
  return (
    <div className="w-72 max-w-[40vw]"><EntitySearch items={options} selectedId={current === defaultId ? null : current} onSelect={onSelect} browse
      placeholder={`${options.find((o) => o.id === defaultId)?.name ?? "All properties"} · search to change…`} ariaLabel="Filter dashboards by property or portfolio" emptyText="No match" /></div>
  );
}
