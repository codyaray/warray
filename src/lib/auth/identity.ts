// Rules for who is asking. Free of next/headers, so the proxy and the pages share them.

// Ways of signing in that prove the person reads the address's inbox. Not "password": Supabase lets anyone with the
// public key register a password for an address that is not theirs, and membership here is by address.
const PROVES_INBOX = new Set(["otp", "magiclink", "invite", "email/signup"]);

/** The address a verified access token vouches for, or null. */
export function emailFromClaims(claims: Record<string, unknown> | null | undefined): string | null {
  if (!claims || claims.is_anonymous || typeof claims.email !== "string" || !claims.email) return null;
  const methods = Array.isArray(claims.amr) ? claims.amr : [];
  const proven = methods.some((m) => PROVES_INBOX.has((m as { method?: string } | null)?.method ?? ""));
  return proven ? claims.email.toLowerCase() : null;
}

/**
 * Skips sign-in under `next dev` only: REAM_DEV_USER_EMAIL says who you are, with that member's roles. Never in a
 * built or deployed app.
 */
export function devUser(): string | null {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL) return null;
  return process.env.REAM_DEV_USER_EMAIL?.trim().toLowerCase() || null;
}
