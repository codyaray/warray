"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { navFor } from "@/lib/site-pages";
import type { Role } from "@/lib/auth/permissions";
import { useOpenMobileNav } from "@/components/MobileMenuButton";
import type { NavMode } from "@/lib/nav-mode";
import { NavModeButton, useSidebarMode } from "@/components/useSidebarMode";

// Adapted from Hedgie Hub's src/app/(admin)/admin/AdminNavigation.tsx: the same sidebar (always open, collapsed to an
// icon rail, or auto-hide), grouped links with collapsible sections, and a drawer on small screens. REAM's pages come
// from src/lib/site-pages.ts; each link needs a permission (src/lib/auth/permissions.ts).

/** The longest matching link wins, so /portfolio/returns lights "Value & returns", not "Real estate owned". */
function activeHref(groups: ReturnType<typeof navFor>, pathname: string | null): string | null {
  if (!pathname) return null;
  const hits = groups.flatMap((g) => g.items).filter((i) => (i.href === "/" ? pathname === "/" : pathname === i.href || pathname.startsWith(`${i.href}/`)));
  hits.sort((a, b) => b.href.length - a.href.length);
  return hits[0]?.href ?? null;
}

interface NavLinksProps {
  groups: ReturnType<typeof navFor>;
  pathname: string | null;
  collapsed: boolean;
  /** Keep headings and labels mounted (hidden while collapsed) so items never move as the rail opens. */
  keepLayout?: boolean;
  onNavigate?: () => void;
}

function NavLinks({ groups, pathname, collapsed, keepLayout, onNavigate }: NavLinksProps) {
  const showLabels = keepLayout || !collapsed;
  const labelFade = keepLayout ? `whitespace-nowrap transition-opacity duration-200 ${collapsed ? "opacity-0" : "opacity-100"}` : "";
  const active = activeHref(groups, pathname);

  return (
    <nav data-sentry-unmask className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden flex-1 min-h-0">
      {groups.map((section) => {
        const containsActiveItem = section.items.some((item) => item.href === active);
        const list = (
          <ul className="space-y-1">
            {section.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active === item.href ? "page" : undefined}
                  className={`flex items-center gap-2 pl-0 pr-3 py-2 rounded-lg transition-colors ${
                    active === item.href
                      ? "bg-plum-50 dark:bg-plum-900/20 text-plum-600 dark:text-plum-400 font-medium"
                      : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                  title={collapsed ? item.title : undefined}
                >
                  <span className="w-8 flex-shrink-0 text-center text-lg">{item.icon}</span>
                  {showLabels && <span className={`whitespace-nowrap ${labelFade}`}>{item.title}</span>}
                </Link>
              </li>
            ))}
          </ul>
        );

        // Collapsible sections fold when the sidebar is open; an icon rail shows every item at a glance.
        if (section.collapsible && (keepLayout || !collapsed)) {
          return (
            <details key={section.name} className="mb-6 group" open={containsActiveItem}>
              <summary
                className={`text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-2 pl-0 pr-3 cursor-pointer select-none list-none flex items-center gap-2 hover:text-slate-700 dark:hover:text-slate-200 ${keepLayout && collapsed ? "pointer-events-none" : ""}`}
                aria-hidden={(keepLayout && collapsed) || undefined}
              >
                <span className="w-8 flex-shrink-0 text-center"><span className="inline-block transition-transform group-open:rotate-90">▸</span></span>
                <span className={`whitespace-nowrap ${labelFade}`}>{section.name}</span>
              </summary>
              {list}
            </details>
          );
        }

        return (
          <div key={section.name} className="mb-6">
            {showLabels && (
              <h2 className={`text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider mb-2 px-3 ${labelFade}`} aria-hidden={collapsed || undefined}>
                {section.name}
              </h2>
            )}
            {list}
          </div>
        );
      })}
    </nav>
  );
}

export default function AppNavigation({ navMode = null, roles }: { navMode?: NavMode | null; roles: Role[] }) {
  const groups = navFor(roles);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const { mode, autoHide, collapsed, railOpen, peekHandlers, setMode } = useSidebarMode(navMode);

  useOpenMobileNav(() => setMobileOpen(true));
  // Close the mobile drawer whenever the route changes.
  useEffect(() => setMobileOpen(false), [pathname]);

  return (
    <>
      {mobileOpen && <div className="lg:hidden fixed inset-0 bg-black/50 z-overlay" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      {/* Mobile slide-in drawer */}
      <aside
        className={`lg:hidden fixed inset-y-0 left-0 z-overlay w-64 h-dvh bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transform transition-transform duration-300 flex flex-col ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
        aria-hidden={!mobileOpen}
        inert={!mobileOpen}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
          <h1 className="text-lg font-bold text-slate-600 dark:text-slate-400">REAM</h1>
          <button onClick={() => setMobileOpen(false)} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors" aria-label="Close navigation menu">✕</button>
        </div>
        <NavLinks groups={groups} pathname={pathname} collapsed={false} onNavigate={() => setMobileOpen(false)} />
      </aside>

      {/* Desktop sidebar. In auto-hide the wrapper holds the rail's width and the aside floats over the page. */}
      <div
        className={`hidden lg:block flex-shrink-0 self-stretch min-h-0 relative transition-all duration-300 ${railOpen ? "z-rail-open" : "z-rail"} ${autoHide || collapsed ? "w-16" : "w-64"}`}
        {...peekHandlers}
      >
        <aside
          aria-label="Sidebar navigation"
          data-auto-hide={autoHide || undefined}
          className={`flex h-full min-h-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-all duration-300 flex-col ${
            autoHide ? `absolute inset-y-0 left-0 overflow-hidden ${railOpen ? "w-64 shadow-xl" : "w-16"}` : collapsed ? "w-16" : "w-64"
          }`}
        >
          <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800 flex-shrink-0">
            {(autoHide || !collapsed) && (
              <h1 className={`text-lg font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap ${autoHide ? `transition-opacity duration-200 ${railOpen ? "opacity-100" : "opacity-0"}` : ""}`}>REAM</h1>
            )}
            <NavModeButton mode={mode} railOpen={railOpen} onChange={setMode} />
          </div>
          <NavLinks groups={groups} pathname={pathname} collapsed={autoHide ? !railOpen : collapsed} keepLayout={autoHide} />
        </aside>
      </div>
    </>
  );
}
