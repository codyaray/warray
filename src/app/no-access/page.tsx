import Link from "next/link";
import { homeFor } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function NoAccessPage() {
  const session = await getSession();
  return (
    <>
      <div className="page-head"><h1>No access</h1></div>
      {session
        ? <p className="sub">Your role does not include this page. <Link href={homeFor(session.roles)}>Go to your dashboard</Link>.</p>
        : <p className="sub">You are not a member of any organization yet. Ask an admin to add you.</p>}
    </>
  );
}
