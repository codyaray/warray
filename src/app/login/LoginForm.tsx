"use client";

import { useActionState } from "react";
import { signIn, type LoginState } from "./actions";

export function LoginForm({ linkFailed }: { linkFailed: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {
    step: "email",
    email: "",
    error: linkFailed ? "That sign-in link didn't work. Each link works once and expires. Ask for a new one." : undefined,
  });
  return (
    <form action={action} className="flex flex-col gap-3">
      {state.step === "email" ? (
        <label key="email" className="field"><span>Email</span>
          <input name="email" type="email" autoComplete="email" defaultValue={state.email} required autoFocus />
        </label>
      ) : (
        <>
          <p className="text-sm">If <b>{state.email}</b> has access, we sent it a link and a code. Open the link, or enter the code here.</p>
          <input type="hidden" name="email" value={state.email} />
          <label key="code" className="field"><span>Code</span>
            <input name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus />
          </label>
        </>
      )}
      {state.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{state.error}</p>}
      <button type="submit" className="btn" disabled={pending}>
        {pending ? "One moment…" : state.step === "email" ? "Email me a link" : "Sign in"}
      </button>
      {/* A full load, which resets the form to its first step. */}
      {state.step === "code" && <a href="/login" className="row-link text-center text-sm">Use a different email, or send again</a>}
    </form>
  );
}
