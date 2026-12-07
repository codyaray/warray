import { NextResponse, type NextRequest } from "next/server";
import { devUser, emailFromClaims } from "@/lib/auth/identity";
import { authClient } from "@/lib/auth/supabase";

const SIGNED_OUT_PAGES = ["/login", "/auth/confirm"];

// Two jobs: save a refreshed session (server components cannot set cookies) and send visitors who are not signed in to
// /login. It is not the gate: every page and action checks for itself (requirePermission).
export async function proxy(request: NextRequest) {
  if (devUser()) return NextResponse.next();
  let response = NextResponse.next({ request });
  const supabase = authClient({
    getAll: () => request.cookies.getAll(),
    setAll: (all, headers) => {
      for (const { name, value } of all) request.cookies.set(name, value);
      response = NextResponse.next({ request });
      for (const { name, value, options } of all) response.cookies.set(name, value, options);
      for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
    },
  });
  const { data } = await supabase.auth.getClaims();
  if (emailFromClaims(data?.claims) || SIGNED_OUT_PAGES.includes(request.nextUrl.pathname)) return response;
  const redirect = NextResponse.redirect(new URL("/login", request.url), 303);
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
