import Link from "next/link";
import { Callout } from "@/components/ui";
import { ACCOUNT_ROLES, type AccountRole } from "@/lib/accounts";
import { can } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import { accountMap } from "@/lib/metrics/accounts";

export type AccountNeed = AccountRole | "expense_groups";

/**
 * Put on any page whose figures depend on mapped accounts. Names what the organization has not mapped, so a missing
 * mapping is never read as a real $0. Renders nothing when everything the page needs is mapped.
 */
export async function MissingAccounts({ needs }: { needs: readonly AccountNeed[] }) {
  const [{ roles, ungrouped }, session] = await Promise.all([accountMap(), requireSession()]);
  const missing = needs.filter((n): n is AccountRole => n !== "expense_groups" && !roles[n]?.length);
  const loose = needs.includes("expense_groups") ? ungrouped : 0;
  if (missing.length === 0 && loose === 0) return null;
  return (
    <Callout>
      <b>Accounts not mapped.</b>{" "}
      {missing.length > 0 && <>No account is mapped for: {missing.map((r) => ACCOUNT_ROLES[r].toLowerCase()).join(", ")}. Figures that depend on these are unknown, even where they show as zero. </>}
      {loose > 0 && <>{loose} expense {loose === 1 ? "account has" : "accounts have"} no expense group and {loose === 1 ? "counts" : "count"} as Other operating. </>}
      {can(session.roles, "org.manage") ? <Link href="/settings/accounts">Map accounts</Link> : "Ask an admin to map them."}
    </Callout>
  );
}
