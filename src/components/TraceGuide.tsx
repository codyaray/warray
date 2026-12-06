"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { TRACES } from "@/lib/traces";

// A small guided walk-through. A link such as /pnl?trace=cfads#line-cfads lands on the number and shows what it is;
// "How is this built?" steps through the pieces, highlighting each on the page. Values are read from the page.

function describe(el: HTMLElement | null): { label: string; value: string } | null {
  if (!el) return null;
  if (el.tagName === "TR") {
    const cells = Array.from(el.querySelectorAll("td")).map((c) => (c as HTMLElement).innerText.trim());
    return { label: cells[0] ?? "", value: cells.slice(1).filter(Boolean).slice(0, 3).join("  ·  ") };
  }
  const text = el.innerText.trim().split("\n").filter(Boolean);
  return { label: text[0] ?? "", value: text.slice(1, 3).join("  ·  ") };
}

export function TraceGuide() {
  const params = useSearchParams();
  const path = usePathname();
  const router = useRouter();
  const key = params.get("trace");
  const trace = key ? TRACES[key] : undefined;
  const [step, setStep] = useState(-1); // -1 = the result; 0.. = the pieces
  const marked = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState<{ label: string; value: string } | null>(null);

  const mark = useCallback((id: string) => {
    marked.current?.classList.remove("trace-hi");
    const el = document.getElementById(id);
    if (!el) { setShown(null); return; }
    el.classList.add("trace-hi");
    marked.current = el;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setShown(describe(el));
  }, []);

  useEffect(() => { setStep(-1); }, [key]);
  useEffect(() => {
    if (!trace) return;
    const id = step < 0 ? trace.result : trace.steps[step]?.id;
    if (id) mark(id);
    return () => { marked.current?.classList.remove("trace-hi"); };
  }, [trace, step, mark]);

  if (!trace) return null;
  const close = () => {
    const next = new URLSearchParams(params.toString());
    next.delete("trace");
    const qs = next.toString();
    router.replace(`${path}${qs ? `?${qs}` : ""}`, { scroll: false });
  };
  const n = trace.steps.length;
  const caption = step < 0 ? "This is the number you clicked." : trace.steps[step].text;

  return (
    <aside className="trace" role="dialog" aria-label={`Where ${trace.title} comes from`}>
      <div className="trace-head">
        <b>{trace.title}</b>
        <button type="button" className="trace-x" onClick={close} aria-label="Close guide">×</button>
      </div>
      <p className="trace-text">{caption}</p>
      {shown && <p className="trace-val"><span>{shown.label}</span> <b>{shown.value}</b></p>}
      <div className="trace-nav">
        {step >= 0 && <button type="button" className="trace-btn" onClick={() => setStep(step - 1)}>Back</button>}
        {step < n - 1 && <button type="button" className="trace-btn primary" onClick={() => setStep(step + 1)}>{step < 0 ? "How is this built?" : "Next"}</button>}
        {step === n - 1 && <button type="button" className="trace-btn primary" onClick={() => setStep(-1)}>Back to the number</button>}
        <button type="button" className="trace-btn" onClick={close}>Done</button>
      </div>
      {step >= 0 && <p className="trace-step">Step {step + 1} of {n}</p>}
    </aside>
  );
}
