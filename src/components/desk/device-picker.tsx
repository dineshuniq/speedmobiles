"use client";

import { Check, Plus, Search, Smartphone } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { DeviceEditor } from "@/components/devices/device-editor";
import { findDevices } from "@/server/actions/tickets";
import { cn } from "@/lib/utils";

const APPLE_LINES = ["iPhone", "iPad", "MacBook", "iMac", "AirPods", "Watch"];

export type DeviceValue = { id: string | null; brand: string; deviceType: string; model: string };
type Option = { id: string; brand: string; deviceType: string; model: string; label: string; parts: number };

/**
 * One device catalogue shared by intake and inventory: type to search, pick a match,
 * or add it inline. Writes a hidden `deviceModelId`; the caller keeps brand / device / model.
 */
export function DevicePicker({
  value,
  onChange,
  name = "deviceModelId",
  canCreate = true,
  className,
  initialQuery = "",
  autoFocus,
}: {
  value: DeviceValue;
  onChange: (v: DeviceValue) => void;
  name?: string;
  canCreate?: boolean;
  className?: string;
  /** Start with this search typed in (e.g. the part's "compatible with" text). */
  initialQuery?: string;
  autoFocus?: boolean;
}) {
  const [q, setQ] = useState(initialQuery);
  const [open, setOpen] = useState(!!initialQuery);
  const [opts, setOpts] = useState<Option[]>([]);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ brand: "", deviceType: "", model: "" });
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const shown = q.trim().length >= 2 ? opts : [];

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return;
    const t = setTimeout(() => start(async () => setOpts(await findDevices(s))), 180);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (o: Option) => {
    onChange({ id: o.id, brand: o.brand, deviceType: o.deviceType, model: o.model });
    setQ("");
    setOpen(false);
    setCreating(false);
  };

  const startCreate = () => {
    // Pre-fill from what was typed: "Samsung Galaxy A54" → Samsung / Phone / Galaxy A54;
    // "iPhone 12" → Apple / iPhone / 12.
    const [first = "", ...rest] = q.trim().split(/\s+/);
    const apple = APPLE_LINES.find((t) => t.toLowerCase() === first.toLowerCase());
    setDraft(apple ? { brand: "Apple", deviceType: apple, model: rest.join(" ") } : { brand: first, deviceType: "Phone", model: rest.join(" ") });
    setCreating(true);
  };

  return (
    <div ref={box} className={cn("relative", className)}>
      <input type="hidden" name={name} value={value.id ?? ""} />
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={value.id ? "Change device…" : "Search the device catalogue: iPhone 13, A54, MacBook Air…"}
          className="h-11 w-full rounded-xl border border-line bg-surface pr-3 pl-10 text-[14px] outline-none placeholder:text-subtle focus:border-ink/50 focus:ring-4 focus:ring-ink/[0.05]"
          aria-label="Search devices"
          autoComplete="off"
          autoFocus={autoFocus}
        />
      </div>
      {value.id && (
        <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-ok">
          <Check className="size-3.5" /> Linked to the device catalogue — stock for this model shows on the job.
        </p>
      )}

      {open && (q.trim().length >= 2 || creating) && (
        <div className="absolute z-20 mt-1.5 w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
          {!creating && (
            <>
              {shown.length > 0 ? (
                <ul className="max-h-72 overflow-y-auto py-1">
                  {shown.map((o) => (
                    <li key={o.id}>
                      <button
                        type="button"
                        onClick={() => pick(o)}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] hover:bg-canvas"
                      >
                        <Smartphone className="size-4 text-subtle" />
                        <span className="flex-1">{o.label}</span>
                        {o.parts > 0 && <span className="text-[12px] text-muted">{o.parts} part{o.parts === 1 ? "" : "s"} stocked</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-3 text-[13px] text-muted">{pending ? "Searching…" : `No device matches “${q.trim()}”.`}</p>
              )}
              {canCreate && (
                <button
                  type="button"
                  onClick={startCreate}
                  className="flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-left text-[13px] font-medium text-ink-2 hover:bg-canvas"
                >
                  <Plus className="size-4" /> Create new device{q.trim() ? ` “${q.trim()}”` : ""}
                </button>
              )}
            </>
          )}
          {creating && (
            <div className="p-3">
              <p className="mb-2 text-[13px] font-medium">New device</p>
              <DeviceEditor
                compact
                initial={draft}
                onCancel={() => setCreating(false)}
                onSaved={(dv) => pick({ ...dv, parts: 0 })}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
