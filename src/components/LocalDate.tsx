"use client";

import { useSyncExternalStore } from "react";
import { isoDay } from "@/lib/format";

const never = () => () => {};

/** The calendar day of a UTC timestamp where the reader is: an evening showing is not "tomorrow". */
export function LocalDate({ iso }: { iso: string }) {
  const day = useSyncExternalStore(never, () => isoDay(iso), () => isoDay(iso, "UTC"));
  return <time dateTime={iso}>{day}</time>;
}
