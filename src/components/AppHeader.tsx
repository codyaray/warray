import MobileMenuButton from "@/components/MobileMenuButton";

// The top bar, as in Hedgie Hub's AppHeader: hamburger (small screens), then the page-wide controls; `children` hold them.
export default function AppHeader({ children }: { children: React.ReactNode }) {
  return (
    <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-end gap-2 px-6 flex-shrink-0 relative z-shell">
      <MobileMenuButton />
      {children}
    </header>
  );
}
