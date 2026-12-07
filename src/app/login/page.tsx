import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignedOutCard } from "@/components/SignedOutCard";
import { getEmail, landingFor } from "@/lib/auth/session";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const email = await getEmail();
  if (email) redirect(await landingFor(email));
  const { error } = await searchParams;
  return (
    <SignedOutCard title="Sign in to REAM">
      <LoginForm linkFailed={error === "link"} />
    </SignedOutCard>
  );
}
