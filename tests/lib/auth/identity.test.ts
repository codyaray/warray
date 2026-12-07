import { afterEach, describe, expect, it, vi } from "vitest";
import { devUser, emailFromClaims } from "@/lib/auth/identity";

const claims = (method: string, extra: Record<string, unknown> = {}) => ({ email: "Ada@Example.com", amr: [{ method, timestamp: 1 }], ...extra });

describe("emailFromClaims", () => {
  it.each(["otp", "magiclink", "invite", "email/signup"])("trusts a %s sign-in", (method) => {
    expect(emailFromClaims(claims(method))).toBe("ada@example.com");
  });

  it.each(["password", "oauth", "anonymous"])("does not trust a %s sign-in, which proves nothing about the inbox", (method) => {
    expect(emailFromClaims(claims(method))).toBeNull();
  });

  it("refuses missing or anonymous claims", () => {
    expect(emailFromClaims(undefined)).toBeNull();
    expect(emailFromClaims({ email: "ada@example.com" })).toBeNull();
    expect(emailFromClaims(claims("otp", { email: "" }))).toBeNull();
    expect(emailFromClaims(claims("otp", { is_anonymous: true }))).toBeNull();
  });
});

describe("devUser", () => {
  afterEach(() => vi.unstubAllEnvs());
  const stub = (env: string, vercel = "") => {
    vi.stubEnv("REAM_DEV_USER_EMAIL", " Ada@Example.com ");
    vi.stubEnv("NODE_ENV", env);
    vi.stubEnv("VERCEL", vercel);
  };

  it("works under next dev only", () => {
    stub("development");
    expect(devUser()).toBe("ada@example.com");
    stub("production");
    expect(devUser()).toBeNull();
    stub("development", "1");
    expect(devUser()).toBeNull();
  });

  it("is off when no address is set", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("REAM_DEV_USER_EMAIL", "");
    expect(devUser()).toBeNull();
  });
});
