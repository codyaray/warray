"use client";

// A client component, so Tooltip gets a real element on the server render too; as a server component its
// child reached Tooltip as a lazy reference, the server HTML lacked Tooltip's classes and hydration mismatched.
import { LogOut } from "lucide-react";
import { signOut } from "@/app/actions/session";
import Tooltip from "@/components/Tooltip";

export function SignOutButton({ email }: { email: string }) {
  return (
    <form action={signOut}>
      <Tooltip content={`Signed in as ${email}. Sign out`}>
        <button type="submit" aria-label="Sign out" className="cursor-pointer rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">
          <LogOut size={18} />
        </button>
      </Tooltip>
    </form>
  );
}
