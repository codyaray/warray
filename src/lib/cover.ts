import type { Status } from "@/components/ui";

/** How worried to be about this many months of operating cash. */
export function coverStatus(months: number | null): Status | undefined {
  if (months === null) return undefined;
  return months >= 3 ? "good" : months >= 1.5 ? "warning" : "serious";
}
