import { redirect } from "next/navigation";
import { confirmLink } from "@/app/login/actions";
import { SignedOutCard } from "@/components/SignedOutCard";

export const dynamic = "force-dynamic";

// Where the emailed link lands. Opening it changes nothing; the button signs in.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token_hash?: string }> }) {
  const { token_hash } = await searchParams;
  if (!token_hash) redirect("/login?error=link");
  return (
    <SignedOutCard title="Sign in to REAM">
      <form action={confirmLink} className="flex flex-col gap-3">
        <input type="hidden" name="token_hash" value={token_hash} />
        <button type="submit" className="btn">Continue</button>
      </form>
    </SignedOutCard>
  );
}
