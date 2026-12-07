import { cookies } from "next/headers";
import { query } from "@/lib/db";
import { parsePeriod, type Period } from "@/lib/period";
import { PERIOD_COOKIE } from "@/lib/period-cookie";

/** The reporting period: a `?period=` in the link wins, then the header's choice (a cookie), then the last 12 months. */
export async function getPeriod(override?: string): Promise<Period> {
  return parsePeriod(override || (await cookies()).get(PERIOD_COOKIE)?.value);
}

/** The oldest month in the ledger (`YYYY-MM`), where a custom range can start. This month when nothing is imported. */
export async function firstLedgerMonth(): Promise<string> {
  const [row] = await query<{ month: string }>("select to_char(coalesce(min(month), current_date), 'YYYY-MM') as month from gold.pnl_monthly");
  return row.month;
}
