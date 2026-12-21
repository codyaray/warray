"use client";

import { useState, useTransition } from "react";
import { saveAccount } from "./actions";

/**
 * A role or expense-group choice for one account that saves as soon as it changes, so nothing is left unsaved on
 * another page of the table. Puts the old value back and says so when the save fails.
 */
export function MappingSelect({ number, field, value, options, emptyLabel, label }: {
  number: string;
  field: "role" | "expense_group";
  value: string;
  options: Record<string, string>;
  emptyLabel: string;
  label: string;
}) {
  const [shown, setShown] = useState(value);
  const [saved, setSaved] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // The server's value changed under us (another save, a refresh): follow it.
  if (value !== saved) {
    setSaved(value);
    setShown(value);
  }

  const change = (next: string) => {
    setShown(next);
    setError(null);
    start(async () => {
      const result = await saveAccount(number, field, next);
      if (!result.ok) {
        setShown(saved);
        setError(result.error);
      }
    });
  };

  return (
    <span className="inline-flex flex-col gap-0.5">
      <select name={`${field}:${number}`} value={shown} onChange={(e) => change(e.target.value)} aria-label={label} aria-busy={pending} aria-invalid={!!error}>
        <option value="">{emptyLabel}</option>
        {Object.entries(options).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
      </select>
      <span role="status" className="text-xs text-slate-500 dark:text-slate-400">{pending ? "Saving…" : ""}</span>
      {error && <span role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </span>
  );
}
