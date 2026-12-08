import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { appfolioOrigin, isSubdomain, nextPageUrl, parseCredentials } from "@/lib/appfolio-credentials";

// Whatever is typed as the subdomain, the credentials can only go to a host directly under appfolio.com.
const fragment = fc.constantFrom(
  "a", "z", "0", "-", ".", "/", "\\", "@", ":", "#", "?", "%2e", "%2f", " ", "\n", "\0", "。", "．", "xn--", "evil.test", "https://", "[", "]",
);
const hostile = fc.oneof(fc.string({ unit: "binary" }), fc.array(fc.oneof(fragment, fc.string({ maxLength: 3 })), { maxLength: 12 }).map((p) => p.join("")));

describe("subdomain validation", () => {
  it("never accepts anything that changes the host", () => {
    fc.assert(
      fc.property(hostile, (typed) => {
        const accepted = parseCredentials(typed, "id", "secret");
        if (!accepted) return;
        expect(accepted.subdomain).toMatch(/^[a-z0-9-]{1,63}$/);
        let url: URL;
        try {
          url = new URL(`${appfolioOrigin(accepted.subdomain)}/api`);
        } catch {
          return; // a malformed "xn--" label: nothing can be sent at all
        }
        expect(url.host).toBe(`${accepted.subdomain}.appfolio.com`);
        expect(url.username + url.password).toBe("");
        expect(url.pathname).toBe("/api");
      }),
      { numRuns: 500 },
    );
  });

  it("accepts every ordinary label", () => {
    const edge = fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789");
    const middle = fc.string({ unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyz0123456789-"), maxLength: 61 });
    fc.assert(fc.property(edge, middle, edge, (a, m, z) => isSubdomain(a + m + z)), { numRuns: 300 });
  });
});

describe("next page links", () => {
  it("are refused or stay on the account, whatever AppFolio sends", () => {
    fc.assert(
      fc.property(hostile, (next) => {
        let followed: string;
        try {
          followed = nextPageUrl(next, "example");
        } catch {
          return;
        }
        expect(new URL(followed).origin).toBe("https://example.appfolio.com");
      }),
      { numRuns: 500 },
    );
  });
});
