import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = { signInWithOtp: vi.fn(), verifyOtp: vi.fn(), signOut: vi.fn() };
const membershipsFor = vi.fn();
const jar = { get: vi.fn(), set: vi.fn(), delete: vi.fn(), getAll: vi.fn(() => []) };
vi.mock("@/lib/auth/server-client", () => ({ serverAuth: async () => ({ auth }) }));
vi.mock("@/lib/auth/session", () => ({
  membershipsFor: (email: string) => membershipsFor(email),
  landingFor: async () => "/dashboard/accountant",
  requireSession: vi.fn(),
}));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

const { signIn, confirmLink } = await import("@/app/login/actions");
const { signOut } = await import("@/app/actions/session");

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
};
const start = { step: "email" as const, email: "" };

beforeEach(() => {
  vi.clearAllMocks();
  auth.signInWithOtp.mockResolvedValue({ error: null });
  auth.verifyOtp.mockResolvedValue({ data: { user: { email: "ada@example.com" } }, error: null });
});

describe("asking for a code", () => {
  it("emails a member", async () => {
    membershipsFor.mockResolvedValue([{ role: "admin" }]);
    expect(await signIn(start, form({ email: " Ada@Example.com " }))).toEqual({ step: "code", email: "ada@example.com" });
    expect(auth.signInWithOtp).toHaveBeenCalledWith({ email: "ada@example.com", options: { shouldCreateUser: true } });
  });

  it("gives a stranger the same answer and sends nothing", async () => {
    membershipsFor.mockResolvedValue([]);
    expect(await signIn(start, form({ email: "bob@example.com" }))).toEqual({ step: "code", email: "bob@example.com" });
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
  });

  it("does not reveal a member through a send failure", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    membershipsFor.mockResolvedValue([{ role: "admin" }]);
    auth.signInWithOtp.mockResolvedValue({ error: { code: "over_email_send_rate_limit" } });
    expect(await signIn(start, form({ email: "ada@example.com" }))).toEqual({ step: "code", email: "ada@example.com" });
    expect(log).toHaveBeenCalledWith("sign-in email not sent: over_email_send_rate_limit");
    log.mockRestore();
  });

  it("rejects something that is not an address", async () => {
    expect(await signIn(start, form({ email: "ada" }))).toMatchObject({ step: "email", error: expect.any(String) });
    expect(membershipsFor).not.toHaveBeenCalled();
  });
});

describe("entering the code", () => {
  it("signs in and goes to the person's dashboard", async () => {
    await expect(signIn(start, form({ email: "ada@example.com", code: "123 456" }))).rejects.toThrow("redirect:/dashboard/accountant");
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: "ada@example.com", token: "123456", type: "email" });
  });

  it("says so when the code is wrong", async () => {
    auth.verifyOtp.mockResolvedValue({ error: { code: "otp_expired" } });
    expect(await signIn(start, form({ email: "ada@example.com", code: "123456" }))).toMatchObject({ step: "code", error: expect.stringContaining("didn't work") });
  });

  it("does not send a malformed code on", async () => {
    expect(await signIn(start, form({ email: "ada@example.com", code: "abc" }))).toMatchObject({ step: "code", error: expect.any(String) });
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });
});

describe("the emailed link", () => {
  it("signs in with its token", async () => {
    await expect(confirmLink(form({ token_hash: "abc" }))).rejects.toThrow("redirect:/dashboard/accountant");
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: "abc", type: "email" });
  });

  it("goes back to the login page when used or expired", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: { code: "otp_expired" } });
    await expect(confirmLink(form({ token_hash: "abc" }))).rejects.toThrow("redirect:/login?error=link");
  });
});

describe("signing out", () => {
  it("ends the session and forgets the organization, role and property choices", async () => {
    await expect(signOut()).rejects.toThrow("redirect:/login");
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(jar.delete).toHaveBeenCalledTimes(3);
  });
});
