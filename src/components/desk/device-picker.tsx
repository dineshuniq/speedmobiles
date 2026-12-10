"use client";

import { Check, Plus, Search, Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { DeviceEditor } from "@/components/devices/device-editor";
import { deviceLabel } from "@/lib/devices";
import { cn } from "@/lib/utils";
import { findDevices } from "@/server/actions/tickets";

const APPLE_LINES = ["iPhone", "iPad", "MacBook", "iMac", "AirPods", "Watch"];

export type DeviceValue = { id: string | null; brand: string; deviceType: string; model: string };
export type DeviceOption = { id: string; brand: string; deviceType: string; model: string; label: string; parts: number };

/** "iPhone 12" → Apple / iPhone / 12; "Samsung Galaxy A54" → Samsung / Phone / Galaxy A54. */
function guessParts(q: string) {
  const [first = "", ...rest] = q.trim().split(/\s+/);
  const apple = APPLE_LINES.find((t) => t.toLowerCase() === first.toLowerCase());
  return apple ? { brand: "Apple", deviceType: apple, model: rest.join(" ") } : { brand: first, deviceType: "Phone", model: rest.join(" ") };
}

/**
 * Search the device catalogue (Settings → Device models). Suggestions show from
 * the first letter (and on focus); a device that isn't there can be added inline,
 * with the same duplicate check as Settings. Calls onPick with the chosen entry.
 */
export function DeviceSearch({
  onPick,
  exclude = [],
  canCreate = true,
  placeholder = "Type to search: iPhone 13, A54, MacBook Air…",
  initialQuery = "",
  autoFocus,
  invalid,
}: {
  onPick: (d: DeviceOption) => void;
  exclude?: string[];
  canCreate?: boolean;
  placeholder?: string;
  initialQuery?: string;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const [q, setQ] = useState(initialQuery);
  const [open, setOpen] = useState(!!initialQuery);
  // Results remember the text they answer, so a fast Enter never picks from the previous search.
  const [found, setFound] = useState<{ q: string; opts: DeviceOption[] } | null>(null);
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState<null | { brand: string; deviceType: string; model: string }>(null);
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const ready = found?.q === q.trim();
  const shown = (found?.opts ?? []).filter((o) => !exclude.includes(o.id));

  // Suggestions follow the typed text (empty = the first few models, for browsing).
  useEffect(() => {
    if (!open) return;
    const s = q.trim();
    let stale = false;
    const t = setTimeout(
      () =>
        start(async () => {
          const opts = await findDevices(s);
          if (!stale) setFound({ q: s, opts });
        }),
      s ? 150 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && (setOpen(false), setCreating(null));
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (o: DeviceOption) => {
    onPick(o);
    setQ("");
    setOpen(false);
    setCreating(null);
    setActive(0);
  };

  return (
    <div ref={box} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle" />
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setCreating(null);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            // Lives inside bigger forms: Enter picks the highlighted model, never submits the form.
            if (e.key === "ArrowDown") (e.preventDefault(), setActive((a) => Math.min(a + 1, shown.length - 1)));
            else if (e.key === "ArrowUp") (e.preventDefault(), setActive((a) => Math.max(a - 1, 0)));
            else if (e.key === "Enter") {
              e.preventDefault();
              if (!ready) return;
              if (shown[active]) pick(shown[active]);
              else if (canCreate && q.trim()) setCreating(guessParts(q));
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          className={cn(
            "h-11 w-full rounded-xl border bg-surface pr-3 pl-10 text-[14px] outline-none placeholder:text-subtle focus:border-ink/50 focus:ring-4 focus:ring-ink/[0.05]",
            invalid ? "border-bad" : "border-line",
          )}
          aria-label="Search device models"
          role="combobox"
          aria-expanded={open}
          autoComplete="off"
          autoFocus={autoFocus}
          data-1p-ignore
          data-lpignore="true"
        />
      </div>

      {open && (
        <div className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
          {creating ? (
            <div className="p-3">
              <p className="mb-2 text-[13px] font-medium">New device model</p>
              <DeviceEditor compact initial={creating} onCancel={() => setCreating(null)} onSaved={(d) => pick({ ...d, parts: 0 })} />
            </div>
          ) : (
            <>
              {shown.length > 0 ? (
                <ul role="listbox" className="max-h-72 overflow-y-auto py-1">
                  {!q.trim() && <li className="px-4 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle">Device models</li>}
                  {shown.map((o, i) => (
                    <li key={o.id} role="option" aria-selected={i === active}>
                      <button
                        type="button"
                        onMouseEnter={() => setActive(i)}
                        onClick={() => pick(o)}
                        className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14px]", i === active && "bg-canvas")}
                      >
                        <Smartphone className="size-4 text-subtle" />
                        <span className="flex-1">{o.label}</span>
                        {o.parts > 0 && <span className="text-[12px] text-muted">{o.parts} part{o.parts === 1 ? "" : "s"} stocked</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-3 text-[13px] text-muted">{pending || !ready ? "Searching…" : q.trim() ? `No model matches “${q.trim()}”.` : "No device models yet."}</p>
              )}
              {canCreate && (
                <button
                  type="button"
                  onClick={() => setCreating(guessParts(q))}
                  className="flex w-full items-center gap-2 border-t border-line px-4 py-2.5 text-left text-[13px] font-medium text-ink-2 hover:bg-canvas"
                >
                  <Plus className="size-4" /> Add a new device model{q.trim() ? ` “${q.trim()}”` : ""}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * One device model from the catalogue. Shows the chosen model as a card;
 * "Change" goes back to search. Writes a hidden `name` input with its id.
 */
export function DevicePicker({
  value,
  onChange,
  name = "deviceModelId",
  canCreate = true,
  className,
  initialQuery,
  autoFocus,
  invalid,
}: {
  value: DeviceValue;
  onChange: (v: DeviceValue) => void;
  name?: string;
  canCreate?: boolean;
  className?: string;
  initialQuery?: string;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const [changing, setChanging] = useState(false);
  const chosen = value.id && !changing;
  return (
    <div className={className}>
      <input type="hidden" name={name} value={value.id ?? ""} />
      {chosen ? (
        <div className="flex items-center gap-3 rounded-xl border border-ink/20 bg-canvas px-4 py-2.5">
          <Smartphone className="size-4 text-ink-2" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-medium">{deviceLabel(value)}</p>
            <p className="flex items-center gap-1 text-[12px] text-ok">
              <Check className="size-3" /> From the device list
            </p>
          </div>
          <button type="button" onClick={() => setChanging(true)} className="h-8 rounded-full px-3 text-[13px] font-medium text-ink-2 hover:bg-black/[0.05]">
            Change
          </button>
        </div>
      ) : (
        <div>
          <DeviceSearch
            canCreate={canCreate}
            initialQuery={initialQuery}
            autoFocus={autoFocus || changing}
            invalid={invalid}
            onPick={(o) => {
              onChange({ id: o.id, brand: o.brand, deviceType: o.deviceType, model: o.model });
              setChanging(false);
            }}
          />
          {changing && value.id && (
            <button type="button" onClick={() => setChanging(false)} className="mt-1.5 text-[12px] text-muted hover:text-ink">
              Keep {deviceLabel(value)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Several device models (a part that fits iPhone 12 and iPhone 12 Pro). Writes one hidden `name` input per model. */
export function DeviceMultiPicker({
  value,
  onChange,
  name = "deviceModelIds",
  invalid,
}: {
  value: { id: string; label: string }[];
  onChange: (v: { id: string; label: string }[]) => void;
  name?: string;
  invalid?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      {value.map((d) => <input key={d.id} type="hidden" name={name} value={d.id} />)}
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((d) => (
            <li key={d.id} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-ink pr-1 pl-3 text-[13px] text-white">
              {d.label}
              <button type="button" onClick={() => onChange(value.filter((x) => x.id !== d.id))} aria-label={`Remove ${d.label}`} className="grid size-6 place-items-center rounded-full hover:bg-white/15">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <DeviceSearch
        invalid={invalid}
        exclude={value.map((d) => d.id)}
        placeholder={value.length ? "Add another model it fits…" : "Type a model it fits: iPhone 13 Pro Max…"}
        onPick={(o) => onChange([...value, { id: o.id, label: o.label }])}
      />
    </div>
  );
}
