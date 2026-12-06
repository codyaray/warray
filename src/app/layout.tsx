import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import AppHeader from "@/components/AppHeader";
import AppNavigation from "@/components/AppNavigation";
import { PeriodPicker } from "@/components/PeriodPicker";
import { ScopePicker } from "@/components/ScopePicker";
import { periodOptions } from "@/lib/period";
import { getPeriod } from "@/lib/period-server";
import { ShortcutsHelpButton } from "@/components/ShortcutsHelpButton";
import ShortcutsProvider from "@/components/shortcuts/ShortcutsProvider";
import ShortcutsLayout from "@/components/shortcuts/ShortcutsPanel";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NAV_MODE_COOKIE } from "@/lib/nav-mode-cookie";
import { isNavMode } from "@/lib/nav-mode";
import { defaultScopeId, getScope, scopeOptions } from "@/lib/scope";
import { ThemeProvider } from "./providers/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = { title: "REAM", description: "Warray Ventures real estate dashboards" };
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [options, scope, defaultId, period] = await Promise.all([scopeOptions(), getScope(), defaultScopeId(), getPeriod()]);
  const stored = (await cookies()).get(NAV_MODE_COOKIE)?.value;
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <div className="relative flex h-dvh overflow-hidden bg-canvas dark:bg-slate-950">
            <AppNavigation navMode={isNavMode(stored) ? stored : null} />
            <div className="flex flex-col flex-1 min-w-0">
              <ShortcutsProvider>
                <AppHeader>
                  <ScopePicker options={options} selectedId={scope.id} defaultId={defaultId} />
                  <PeriodPicker options={periodOptions()} selectedId={period.id} />
                  <ShortcutsHelpButton />
                  <ThemeToggle />
                </AppHeader>
                <ShortcutsLayout>
                  <main className="min-w-0 flex-1 overflow-auto p-4">{children}</main>
                </ShortcutsLayout>
              </ShortcutsProvider>
            </div>
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
