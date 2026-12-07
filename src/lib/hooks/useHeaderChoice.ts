"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * A header filter saved in a cookie that a drill-down link can override in the address (`?e=`, `?period=`).
 * The address wins over the cookie, so choosing in the header also removes it; otherwise the choice would do nothing.
 */
export function useHeaderChoice(cookie: string, param: string) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const fromUrl = params.get(param);

  function choose(value: string) {
    document.cookie = `${cookie}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
    if (fromUrl !== null) {
      const rest = new URLSearchParams(params.toString());
      rest.delete(param);
      const query = rest.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    }
    router.refresh();
  }

  return { fromUrl, choose };
}
