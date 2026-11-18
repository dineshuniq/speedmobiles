"use client";

import { Check, PackageSearch, Search } from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";
import { cn, formatINR } from "@/lib/utils";
import { fitInventoryPart } from "@/server/actions/inventory";
import type { ActionState } from "@/server/actions/tickets";
import { AddPartForm } from "./controls";

export type PickerItem = {
  id: string;
  name: string;
  category: string;
  grade: string | null;
  location: string | null;
  sellPrice: number | null;
  quantity: number;
  compatibleWith: string | null;
  fit: number;
};

/**
 * Stock picker on the job: parts that fit this device first, one tap to fit.
 * Stock is deducted atomically on the server; the button shows what's left.
 */
export function PartsPicker({ ticketId, items, device }: { ticketId: string; items: PickerItem[]; device: string }) {
  const [q, setQ] = useState("");
  const [freeText, setFreeText] = useState(false);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<ActionState>(null);

  // Confirmation clears itself so it never describes stale stock.
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? items.filter((i) => `${i.name} ${i.category} ${i.compatibleWith ?? ""}`.toLowerCase().includes(s)) : items.filter((i) => i.fit >= 2);
    return list.slice(0, s ? 30 : 8);
  }, [q, items]);
  const fitting = items.filter((i) => i.fit >= 2).length;

  const use = (id: string) => {
    setBusyId(id);
    setMsg(null);
    const fd = new FormData();
    fd.set("itemId", id);
    fd.set("quantity", "1");
    start(async () => {
      setMsg(await fitInventoryPart(ticketId, null, fd));
      setBusyId(null);
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search stock: display, battery, port…"
          className="h-10 w-full rounded-xl border border-line bg-surface pr-3 pl-10 text-[14px] outline-none placeholder:text-subtle focus:border-ink/50 focus:ring-4 focus:ring-ink/[0.05]"
          aria-label="Search stock"
        />
      </div>

      {!q && (
        <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">
          {fitting ? `In stock for ${device}` : `Nothing stocked is marked for ${device} — search all stock`}
        </p>
      )}

      {shown.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {shown.map((i) => {
            const out = i.quantity <= 0;
            return (
              <li key={i.id} className="flex items-center gap-3 bg-surface px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium">{i.name}</p>
                  <p className="truncate text-[12px] text-muted">
                    {[i.grade, i.location, formatINR(i.sellPrice)].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <span className={cn("shrink-0 text-[12px] font-semibold tabular-nums", out ? "text-bad" : i.quantity <= 2 ? "text-warn" : "text-muted")}>
                  {out ? "Out" : `${i.quantity} left`}
                </span>
                <button
                  type="button"
                  disabled={out || pending}
                  onClick={() => use(i.id)}
                  className="h-8 shrink-0 rounded-full bg-ink px-3.5 text-[13px] font-medium text-white transition-opacity hover:bg-black disabled:opacity-30"
                >
                  {busyId === i.id ? "Adding…" : "Use"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q && shown.length === 0 && (
        <p className="flex items-center gap-2 text-[13px] text-muted">
          <PackageSearch className="size-4" /> No stock matches “{q}”.
        </p>
      )}

      {msg?.message && (
        <p className={cn("flex items-center gap-2 rounded-xl px-3 py-2 text-[13px]", msg.ok ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad")}>
          {msg.ok && <Check className="size-3.5" />}
          {msg.message}
        </p>
      )}

      <button type="button" onClick={() => setFreeText((v) => !v)} className="w-fit text-[13px] font-medium text-ink-2 hover:text-ink">
        {freeText ? "Hide" : "Part not in stock? Add it by name"}
      </button>
      {freeText && <AddPartForm ticketId={ticketId} />}
    </div>
  );
}
