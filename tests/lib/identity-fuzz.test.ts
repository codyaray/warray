import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { emailFromClaims } from "@/lib/auth/identity";

const PROOF = ["otp", "magiclink", "invite", "email/signup"];
const method = fc.oneof(fc.constantFrom(...PROOF, "password", "oauth", "totp", "OTP", "otp "), fc.string());
const entry = fc.oneof(fc.record({ method }), fc.anything());
const claims = fc.record(
  { email: fc.oneof(fc.emailAddress(), fc.anything()), amr: fc.oneof(fc.array(entry), fc.anything()), is_anonymous: fc.anything() },
  { requiredKeys: [] },
);

describe("emailFromClaims, any claims", () => {
  it("never throws, and names an address only when the token's own methods prove the inbox", () => {
    fc.assert(fc.property(claims, (c) => {
      const email = emailFromClaims(c as Record<string, unknown>);
      if (email === null) return;
      expect(email).toBe(String(c.email).toLowerCase());
      expect((c.amr as { method?: string }[]).some((m) => PROOF.includes(m?.method as string))).toBe(true);
      expect(c.is_anonymous).toBeFalsy();
    }), { numRuns: 500 });
  });
});
