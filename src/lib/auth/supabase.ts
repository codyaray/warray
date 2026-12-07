import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";

// Supabase is used for sign-in only: data is read straight from Postgres (db-core). Both values are server-side here,
// there is no browser client, so the session cookies can be HttpOnly.
export function authConfig(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set. Run: node --env-file=.env.local scripts/db-logins.ts");
  }
  return { url, key };
}

export function authClient(cookies: CookieMethodsServer) {
  const { url, key } = authConfig();
  return createServerClient(url, key, {
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" },
    cookies,
  });
}

const checked = globalThis as unknown as { __emailConfirmations?: Promise<void> };

/**
 * Refuse to trust any session while Supabase confirms addresses automatically: then anyone could change their account's
 * address to a member's without ever reading that inbox.
 */
export function assertEmailsAreConfirmed(): Promise<void> {
  checked.__emailConfirmations ??= (async () => {
    const { url, key } = authConfig();
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, cache: "no-store" });
    const settings = response.ok ? ((await response.json()) as { mailer_autoconfirm?: boolean }) : null;
    if (settings?.mailer_autoconfirm !== false) {
      throw new Error("Supabase Auth must require email confirmation (auth.email.enable_confirmations). Restart Supabase after changing supabase/config.toml.");
    }
  })().catch((e) => {
    checked.__emailConfirmations = undefined;
    throw e;
  });
  return checked.__emailConfirmations;
}
