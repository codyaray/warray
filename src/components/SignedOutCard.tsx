import type { ReactNode } from "react";

/** A centred card for the pages seen before signing in. */
export function SignedOutCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto mt-24 w-full max-w-sm px-4">
      <div className="card p-6">
        <h1 className="mb-4 text-lg font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}
