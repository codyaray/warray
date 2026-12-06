"use server";

import { cookies } from "next/headers";
import { isNavMode } from "@/lib/nav-mode";
import { NAV_MODE_COOKIE } from "@/lib/nav-mode-cookie";

/** Remember how the sidebar should behave. Hub keeps this on the signed-in member's profile; REAM has no sign-in yet, so it is a cookie. */
export async function updateNavMode(mode: string): Promise<{ error?: string }> {
  if (!isNavMode(mode)) return { error: "Unknown sidebar mode" };
  (await cookies()).set(NAV_MODE_COOKIE, mode, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return {};
}
