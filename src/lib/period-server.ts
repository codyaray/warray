import { cookies } from "next/headers";
import { parsePeriod, type Period } from "@/lib/period";
import { PERIOD_COOKIE } from "@/lib/period-cookie";

/** The reporting period: a `?period=` in the link wins, then the header's choice (a cookie), then the last 12 months. */
export async function getPeriod(override?: string): Promise<Period> {
  return parsePeriod(override || (await cookies()).get(PERIOD_COOKIE)?.value);
}
