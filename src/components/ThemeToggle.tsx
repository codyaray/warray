"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import Tooltip from "@/components/Tooltip";

/** Light, dark or follow the system (next-themes sets the `dark` class on <html>, as in Hedgie Hub). */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const order = ["system", "light", "dark"] as const;
  const current = (mounted ? theme : "system") as (typeof order)[number];
  const next = order[(order.indexOf(current) + 1) % order.length];
  const icon = current === "light" ? "☀️" : current === "dark" ? "🌙" : "🖥️";
  return (
    <Tooltip content={`Theme: ${current}. Click for ${next}`}>
      <button type="button" onClick={() => setTheme(next)} aria-label={`Theme: ${current}. Switch to ${next}`}
        className="h-10 w-10 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800">
        <span aria-hidden="true">{icon}</span>
      </button>
    </Tooltip>
  );
}
