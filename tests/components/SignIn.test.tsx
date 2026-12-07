// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const signIn = vi.fn();
const getEmail = vi.fn();
vi.mock("@/app/login/actions", () => ({ signIn: (...args: unknown[]) => signIn(...args), confirmLink: vi.fn() }));
vi.mock("@/app/actions/session", () => ({ signOut: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getEmail: () => getEmail(), landingFor: async () => "/home" }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));

const { LoginForm } = await import("@/app/login/LoginForm");
const { default: LoginPage } = await import("@/app/login/page");
const { default: ConfirmPage } = await import("@/app/auth/confirm/page");
const { SignOutButton } = await import("@/components/SignOutButton");

beforeEach(() => { signIn.mockReset(); getEmail.mockReset().mockResolvedValue(null); });

describe("login form", () => {
  it("asks for an address, then for the code sent to it", async () => {
    signIn.mockResolvedValue({ step: "code", email: "ada@example.com" });
    render(<LoginForm linkFailed={false} />);
    await userEvent.type(screen.getByLabelText("Email"), "ada@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Email me a link" }));
    expect(await screen.findByLabelText("Code")).toBeInTheDocument();
    expect(signIn.mock.calls[0][1].get("email")).toBe("ada@example.com");
  });
});

describe("login page", () => {
  const open = async (error?: string) => render(await LoginPage({ searchParams: Promise.resolve({ error }) }));

  it("explains a link that did not work", async () => {
    await open("link");
    expect(screen.getByRole("alert")).toHaveTextContent("link didn't work");
  });

  it("sends someone already signed in on", async () => {
    getEmail.mockResolvedValue("ada@example.com");
    await expect(open()).rejects.toThrow("redirect:/home");
  });
});

describe("emailed link page", () => {
  it("waits for a click before using the token", async () => {
    render(await ConfirmPage({ searchParams: Promise.resolve({ token_hash: "abc" }) }));
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();
  });

  it("sends a link with no token back to the login page", async () => {
    await expect(ConfirmPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("redirect:/login?error=link");
  });
});

describe("sign out button", () => {
  it("is named", () => {
    render(<SignOutButton email="ada@example.com" />);
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });
});
