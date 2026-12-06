"use client";

import { useRouter } from "next/navigation";
import EntitySearch, { type SearchItem } from "@/components/EntitySearch";
import { SCOPE_COOKIE } from "@/lib/scope-cookie";

/** Search-and-pick scope for every dashboard: all properties, one portfolio, or one property. */
export function ScopePicker({ options, selectedId, defaultId }: { options: SearchItem[]; selectedId: string; defaultId: string }) {
  const router = useRouter();
  function onSelect(item: SearchItem | null) {
    // Clearing the box returns to the default view.
    const id = item?.id ?? defaultId;
    document.cookie = `${SCOPE_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }
  return (
    <div className="w-72 max-w-[40vw]"><EntitySearch items={options} selectedId={selectedId === defaultId ? null : selectedId} onSelect={onSelect} browse
      placeholder={`${options.find((o) => o.id === defaultId)?.name ?? "All properties"} · search to change…`} ariaLabel="Filter dashboards by property or portfolio" emptyText="No match" /></div>
  );
}
