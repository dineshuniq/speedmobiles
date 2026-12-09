"use client";

import { Check, Pencil, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { splitIssues } from "@/lib/issues";
import { cn } from "@/lib/utils";

/**
 * Type one issue, press Enter (or Add): it becomes its own block that can be
 * edited or removed. Submits as one value per line in a hidden input.
 * Text still in the box when the form is sent counts as a block too.
 */
export function IssueBlocks({
  name,
  defaultValue,
  placeholder,
  suggestions = [],
  invalid,
}: {
  name: string;
  defaultValue?: string | null;
  placeholder: string;
  suggestions?: readonly string[];
  invalid?: boolean;
}) {
  const [items, setItems] = useState<string[]>(() => splitIssues(defaultValue));
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const box = useRef<HTMLInputElement>(null);
  const value = [...items, draft.trim()].filter(Boolean).join("\n");

  const add = (text = draft) => {
    const t = text.trim().replace(/\s+/g, " ");
    if (!t) return;
    setItems((xs) => (xs.some((x) => x.toLowerCase() === t.toLowerCase()) ? xs : [...xs, t]));
    setDraft("");
    box.current?.focus();
  };
  const commitEdit = () => {
    if (editing === null) return;
    const t = editText.trim().replace(/\s+/g, " ");
    setItems((xs) => (t ? xs.map((x, i) => (i === editing ? t : x)) : xs.filter((_, i) => i !== editing)));
    setEditing(null);
  };
  const unused = suggestions.filter((s) => !items.some((x) => x.toLowerCase() === s.toLowerCase()));

  return (
    <div className={cn("rounded-2xl border bg-surface p-2", invalid ? "border-bad" : "border-line")}>
      <input type="hidden" name={name} value={value} />
      {items.length > 0 && (
        <ul className="mb-2 flex flex-col gap-1.5">
          {items.map((it, i) => (
            <li key={`${i}-${it}`} className="group flex items-center gap-2 rounded-xl bg-canvas px-3 py-2 text-[14px]">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-white">{i + 1}</span>
              {editing === i ? (
                <>
                  <input
                    autoFocus
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.preventDefault(), commitEdit());
                      if (e.key === "Escape") (e.preventDefault(), setEditing(null));
                    }}
                    onBlur={commitEdit}
                    autoComplete="off"
                    aria-label={`Edit item ${i + 1}`}
                    className="h-7 min-w-0 flex-1 rounded-lg border border-ink/30 bg-surface px-2 text-[14px] outline-none"
                  />
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={commitEdit} aria-label="Save" className="text-ok"><Check className="size-4" /></button>
                </>
              ) : (
                <>
                  <span className="min-w-0 flex-1 break-words">{it}</span>
                  <button type="button" onClick={() => (setEditing(i), setEditText(it))} aria-label={`Edit “${it}”`} className="grid size-7 place-items-center rounded-full text-subtle hover:bg-black/[0.05] hover:text-ink">
                    <Pencil className="size-3.5" />
                  </button>
                  <button type="button" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} aria-label={`Remove “${it}”`} className="grid size-7 place-items-center rounded-full text-subtle hover:bg-black/[0.05] hover:text-bad">
                    <X className="size-4" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <input
          ref={box}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.preventDefault(), add());
            if (e.key === "Backspace" && !draft && items.length) setItems((xs) => xs.slice(0, -1));
          }}
          placeholder={items.length ? "Add another…" : placeholder}
          autoComplete="off"
          aria-label={placeholder}
          className="h-10 min-w-0 flex-1 rounded-xl px-2.5 text-[14px] outline-none placeholder:text-subtle"
        />
        <button type="button" onClick={() => add()} disabled={!draft.trim()} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-[13px] font-medium text-white disabled:opacity-30">
          <Plus className="size-4" /> Add
        </button>
      </div>
      {unused.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5 px-1 pb-1">
          {unused.slice(0, 8).map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="h-7 rounded-full border border-line px-2.5 text-[12px] text-ink-2 hover:border-ink/40">
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Read-only rendering of stored blocks. */
export function IssueList({ text, className }: { text: string | null | undefined; className?: string }) {
  const items = splitIssues(text);
  if (!items.length) return <span className="text-subtle">—</span>;
  if (items.length === 1) return <span className={className}>{items[0]}</span>;
  return (
    <ul className={cn("list-disc space-y-0.5 pl-4", className)}>
      {items.map((x, i) => <li key={i}>{x}</li>)}
    </ul>
  );
}
