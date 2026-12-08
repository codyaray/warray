import Link from "next/link";
import { Callout } from "@/components/ui";
import { can, type Role } from "@/lib/auth/permissions";
import { importHealth } from "@/lib/metrics/import-health";

/** Says when the figures may be out of date or incomplete. Renders nothing after a recent, clean import. */
export async function ImportWarning({ roles }: { roles: readonly Role[] }) {
  const { last_ok, stale, failed } = await importHealth();
  if (!stale && failed.length === 0) return null;
  return (
    <Callout>
      <b>Data may be out of date.</b>{" "}
      {stale && (last_ok ? <>The last successful import was {last_ok}. </> : <>Nothing has been imported yet. </>)}
      {failed.length > 0 && <>The latest import failed for: {failed.map((r) => r.replaceAll("_", " ")).join(", ")}. Figures from these may be old or missing. </>}
      {can(roles, "data.read") && <Link href="/data">Data coverage</Link>}
    </Callout>
  );
}
