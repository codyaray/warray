"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { serverAuth } from "@/lib/auth/server-client";
import { landingFor, membershipsFor } from "@/lib/auth/session";

export interface LoginState {
  step: "email" | "code";
  email: string;
  error?: string;
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** Emails a link and code to a member. */
async function sendCode(email: string): Promise<void> {
  // Only members are emailed, and the answer is the same either way, so the form does not tell who is a member.
  if (!(await membershipsFor(email)).length) return;
  const { error } = await (await serverAuth()).auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) console.error(`sign-in email not sent: ${error.code ?? error.status}`);
}

async function arrive(email: string): Promise<never> {
  const to = await landingFor(email);
  revalidatePath("/", "layout");
  redirect(to);
}

/** The login form's two steps: ask for an address, then for the code sent to it. */
export async function signIn(_previous: LoginState, form: FormData): Promise<LoginState> {
  const email = text(form, "email").toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { step: "email", email, error: "Enter your email address." };

  if (!form.has("code")) {
    await sendCode(email);
    return { step: "code", email };
  }

  const token = text(form, "code").replace(/\s+/g, "");
  if (!/^\d{6,8}$/.test(token)) return { step: "code", email, error: "Enter the code from the email, digits only." };
  const { error } = await (await serverAuth()).auth.verifyOtp({ email, token, type: "email" });
  if (error) return { step: "code", email, error: "That code didn't work. It may have expired or been replaced by a newer email." };
  return arrive(email);
}

/**
 * The button behind the emailed link. A button, not the link itself, because mail scanners open links and would use up
 * the one-time token.
 */
export async function confirmLink(form: FormData) {
  const { data, error } = await (await serverAuth()).auth.verifyOtp({ token_hash: text(form, "token_hash"), type: "email" });
  const email = data?.user?.email;
  if (error || !email) redirect("/login?error=link");
  await arrive(email);
}
