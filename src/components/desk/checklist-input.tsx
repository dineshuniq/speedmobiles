"use client";

import { useState } from "react";
import type { ChecklistEntry, CheckResult } from "@/lib/job-sheet";
import { cn } from "@/lib/utils";

const OPTIONS: { value: CheckResult; label: string; active: string }[] = [
  { value: "working", label: "Working", active: "bg-ok text-white" },
  { value: "not_working", label: "Not working", active: "bg-bad text-white" },
  { value: "not_tested", label: "Not tested", active: "bg-ink-2 text-white" },
];

/** Pre-repair functional checklist. Serialized to a hidden JSON input. */
export function ChecklistInput({ name, initial }: { name: string; initial: ChecklistEntry[] }) {
  const [items, setItems] = useState(initial);
  const set = (key: string, result: CheckResult) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, result } : x)));

  return (
    <div>
      <input type="hidden" name={name} value={JSON.stringify(items)} />
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] text-muted">Test each function with the customer present.</p>
        <button
          type="button"
          onClick={() => setItems((xs) => xs.map((x) => ({ ...x, result: "working" })))}
          className="text-[13px] font-medium text-ink-2 hover:text-ink"
        >
          Mark all working
        </button>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
        {items.map((it) => (
          <li key={it.key} className="flex flex-wrap items-center justify-between gap-3 bg-surface px-4 py-2.5">
            <span className="text-[14px] font-medium">{it.label}</span>
            <div role="radiogroup" aria-label={it.label} className="flex rounded-full bg-black/[0.04] p-0.5">
              {OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  role="radio"
                  aria-checked={it.result === o.value}
                  onClick={() => set(it.key, o.value)}
                  className={cn(
                    "h-7 rounded-full px-3 text-[12px] font-medium transition-colors",
                    it.result === o.value ? o.active : "text-muted hover:text-ink",
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
