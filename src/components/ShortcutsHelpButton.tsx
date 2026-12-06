"use client";

import Kbd from "@/components/Kbd";
import { useShortcutsPanel } from "@/components/shortcuts/ShortcutsProvider";

/** Opens the keyboard shortcuts panel (the same panel the ? key opens). */
export function ShortcutsHelpButton() {
  const panel = useShortcutsPanel();
  if (!panel.available) return null;
  return (
    <button type="button" onClick={() => (panel.open ? panel.closePanel() : panel.openPanel("help_menu"))} aria-keyshortcuts="?"
      className="h-10 px-3 flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm text-slate-700 dark:text-slate-300">
      Shortcuts <Kbd keys={["?"]} />
    </button>
  );
}
