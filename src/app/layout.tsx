import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import AppHeader from "@/components/AppHeader";
import AppNavigation from "@/components/AppNavigation";
import { ImportWarning } from "@/components/ImportWarning";
import { PeriodPicker } from "@/components/PeriodPicker";
import { ScopePicker } from "@/components/ScopePicker";
import { SessionSwitcher } from "@/components/SessionSwitcher";
import { SignOutButton } from "@/components/SignOutButton";
import { devUser } from "@/lib/auth/identity";
import { getEmail, getSession } from "@/lib/auth/session";
import { periodOptions } from "@/lib/period";
import { firstLedgerMonth, getPeriod } from "@/lib/period-server";
import { ShortcutsHelpButton } from "@/components/ShortcutsHelpButton";
import ShortcutsProvider from "@/components/shortcuts/ShortcutsProvider";
import ShortcutsLayout from "@/components/shortcuts/ShortcutsPanel";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NAV_MODE_COOKIE } from "@/lib/nav-mode-cookie";
import { isNavMode } from "@/lib/nav-mode";
import { defaultScopeId, getScope, scopeOptions } from "@/lib/scope";
import { ThemeProvider } from "./providers/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = { title: "REAM", description: "Real estate dashboards on AppFolio data" };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  // No redirect here: /no-access renders inside this layout, so someone with no organization must still get a shell.
  const email = await getEmail();
  if (!email) {
    return (
      <html lang="en" suppressHydrationWarning>
        <body>
          <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
            <main className="min-h-dvh bg-canvas dark:bg-slate-950">{children}</main>
          </ThemeProvider>
        </body>
      </html>
    );
  }
  const session = await getSession();
  const [picker, period] = await Promise.all([session ? Promise.all([scopeOptions(), getScope(), defaultScopeId(), firstLedgerMonth()]) : null, getPeriod()]);
  const stored = (await cookies()).get(NAV_MODE_COOKIE)?.value;
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <div className="relative flex h-dvh overflow-clip bg-canvas dark:bg-slate-950">
            <AppNavigation navMode={isNavMode(stored) ? stored : null} roles={session?.roles ?? []} />
            <div className="flex flex-col flex-1 min-w-0">
              <ShortcutsProvider>
                <AppHeader>
                  {session && <SessionSwitcher orgs={session.orgs} orgId={session.orgId} viewingAs={session.viewingAs} canViewAs={session.canViewAs} />}
                  {picker && <ScopePicker options={picker[0]} selectedId={picker[1].id} defaultId={picker[2]} />}
                  {picker && <PeriodPicker options={periodOptions()} selectedId={period.id} firstMonth={picker[3]} />}
                  <ShortcutsHelpButton />
                  <ThemeToggle />
                  {!devUser() && <SignOutButton email={email} />}
                </AppHeader>
                <ShortcutsLayout>
                  <main className="min-w-0 flex-1 overflow-auto p-4">
                    {session && <ImportWarning roles={session.roles} />}
                    {children}
                  </main>
                </ShortcutsLayout>
              </ShortcutsProvider>
            </div>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
