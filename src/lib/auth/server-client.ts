import { cookies } from "next/headers";
import { authClient } from "@/lib/auth/supabase";

/** The sign-in client for server components and server actions. */
export async function serverAuth() {
  const jar = await cookies();
  return authClient({
    getAll: () => jar.getAll(),
    setAll: (all) => {
      try {
        for (const { name, value, options } of all) jar.set(name, value, options);
      } catch {
        // A server component cannot set cookies; src/proxy.ts has already saved a refreshed session.
      }
    },
  });
}
