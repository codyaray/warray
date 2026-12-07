import Link from "next/link";
import { homeFor } from "@/lib/auth/permissions";
import { getEmail, getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function NoAccessPage() {
  const [email, session] = await Promise.all([getEmail(), getSession()]);
  return (
    <>
      <div className="page-head"><h1>No access</h1></div>
      {session
        ? <p className="sub">Your role does not include this page. <Link href={homeFor(session.roles)}>Go to your dashboard</Link>.</p>
        : <p className="sub">{email ? `${email} is not a member of any organization.` : "You are not signed in."} Ask an admin to add you.</p>}
    </>
  );
}
