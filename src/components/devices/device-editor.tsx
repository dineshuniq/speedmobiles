"use client";

import { AlertTriangle, Smartphone, X } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { DEVICE_TYPES, deviceKey, deviceLabel, tidy, type DeviceParts } from "@/lib/devices";
import { cn } from "@/lib/utils";
import { checkDeviceDuplicate, createDeviceModel, mergeDeviceModel, updateDeviceModel } from "@/server/actions/devices";

export type DeviceMatch = { id: string; brand: string; deviceType: string; model: string; label: string };

const input =
  "h-10 w-full rounded-xl border border-line bg-surface px-3 text-[14px] outline-none placeholder:text-subtle focus:border-ink/50 focus:ring-4 focus:ring-ink/[0.05]";

/**
 * Add or rename a catalogue device. Names are compared ignoring capitals and
 * spaces; a clash is flagged while typing and, on save, opens a popup showing
 * the existing entry (use it / merge into it, or cancel). Nothing duplicates.
 */
export function DeviceEditor({
  id,
  initial,
  onSaved,
  onCancel,
  onUseExisting,
  compact,
}: {
  /** Set when renaming an existing entry. */
  id?: string;
  initial?: Partial<DeviceParts>;
  onSaved: (d: DeviceMatch) => void;
  onCancel?: () => void;
  /** Create mode: the user chose the existing entry from the popup. */
  onUseExisting?: (d: DeviceMatch) => void;
  compact?: boolean;
}) {
  const [v, setV] = useState<DeviceParts>({ brand: initial?.brand ?? "", deviceType: initial?.deviceType ?? "", model: initial?.model ?? "" });
  const [clash, setClash] = useState<DeviceMatch | null>(null);
  const [popup, setPopup] = useState<DeviceMatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const complete = !!(v.brand.trim() && v.deviceType.trim() && v.model.trim());
  const key = complete ? deviceKey(v) : "";
  const unchanged = !!id && initial && key === deviceKey({ brand: initial.brand ?? "", deviceType: initial.deviceType ?? "", model: initial.model ?? "" });

  // Live duplicate warning (debounced).
  useEffect(() => {
    if (!key) return;
    let live = true;
    const t = setTimeout(async () => {
      const m = await checkDeviceDuplicate(v, id ?? null);
      if (live) setClash(m);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-check only when the identity changes
  }, [key, id]);

  const set = (k: keyof DeviceParts) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setV((x) => ({ ...x, [k]: e.target.value }));
    setError(null);
  };

  const save = () =>
    start(async () => {
      const r = id ? await updateDeviceModel(id, v) : await createDeviceModel(v);
      if (r.ok) return onSaved(r.device);
      if (r.conflict) return setPopup(r.conflict);
      setError(r.message);
    });

  const submit = () => {
    if (!complete) return setError("Fill in the brand, device type and model.");
    if (unchanged) return onCancel ? onCancel() : setError("Nothing has changed.");
    save();
  };

  const merge = (into: DeviceMatch) =>
    start(async () => {
      const r = await mergeDeviceModel(id!, into.id);
      if (!r.ok) return setError(r.message);
      setPopup(null);
      onSaved(into);
    });

  return (
    <div
      className="flex flex-col gap-3"
      onKeyDown={(e) => {
        // Often sits inside a bigger form (intake): Enter saves the device, never submits the job.
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
          e.preventDefault();
          if (!pending) submit();
        }
      }}
    >
      <div className={cn("grid gap-2", compact ? "grid-cols-3" : "sm:grid-cols-3")}>
        <label className="flex flex-col gap-1">
          {!compact && <span className="text-[12px] font-medium text-muted">Brand</span>}
          <input value={v.brand} onChange={set("brand")} placeholder="Apple" aria-label="Brand" autoComplete="off" className={input} />
        </label>
        <label className="flex flex-col gap-1">
          {!compact && <span className="text-[12px] font-medium text-muted">Device type</span>}
          <input value={v.deviceType} onChange={set("deviceType")} placeholder="iPhone" list="device-type-list" aria-label="Device type" autoComplete="off" className={input} />
        </label>
        <label className="flex flex-col gap-1">
          {!compact && <span className="text-[12px] font-medium text-muted">Model</span>}
          <input value={v.model} onChange={set("model")} placeholder="13 Pro" aria-label="Model" autoComplete="off" className={input} />
        </label>
        <datalist id="device-type-list">{DEVICE_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
      </div>

      {complete && (
        <p className="text-[12px] text-muted">
          Saved as <span className="font-medium text-ink">{deviceLabel({ brand: tidy(v.brand), deviceType: tidy(v.deviceType), model: tidy(v.model) })}</span>
          <span className="ml-1.5 font-mono text-[11px] text-subtle">({key})</span>
        </p>
      )}
      {clash && complete && !unchanged && (
        <p className="flex items-start gap-1.5 rounded-xl bg-warn/10 px-3 py-2 text-[12px] text-warn">
          <AlertTriangle className="mt-px size-3.5 shrink-0" />
          Already in the list as “{clash.label}”. Capitals and spaces don’t make a different device.
        </p>
      )}
      {error && <p className="text-[12px] text-bad">{error}</p>}

      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className="h-9 rounded-full px-3.5 text-[13px] text-muted hover:text-ink">
            Cancel
          </button>
        )}
        <button
          type="button"
          disabled={pending}
          onClick={submit}
          className="h-9 rounded-full bg-ink px-4 text-[13px] font-medium text-white"
        >
          {pending ? "Saving…" : id ? "Save changes" : "Add device"}
        </button>
      </div>

      {popup && (
        <ConflictDialog
          entered={deviceLabel({ brand: tidy(v.brand), deviceType: tidy(v.deviceType), model: tidy(v.model) })}
          existing={popup}
          pending={pending}
          confirmLabel={id ? "Merge into existing" : "Use existing device"}
          confirmHint={
            id
              ? "Stock and job links of this entry move to the existing one, then this entry is removed."
              : "Nothing new is created; the existing entry is used."
          }
          onConfirm={() => (id ? merge(popup) : (setPopup(null), (onUseExisting ?? onSaved)(popup)))}
          onCancel={() => setPopup(null)}
        />
      )}
    </div>
  );
}

export function ConflictDialog({
  entered,
  existing,
  confirmLabel,
  confirmHint,
  pending,
  onConfirm,
  onCancel,
}: {
  entered: string;
  existing: DeviceMatch;
  confirmLabel: string;
  confirmHint: string;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="dup-title" className="w-full max-w-md rounded-3xl bg-surface p-6 shadow-lift">
        <div className="flex items-start justify-between gap-4">
          <h2 id="dup-title" className="text-[17px] font-semibold">This device already exists</h2>
          <button type="button" onClick={onCancel} aria-label="Close" className="text-subtle hover:text-ink">
            <X className="size-5" />
          </button>
        </div>
        <p className="mt-1 text-[13px] text-muted">Names are matched ignoring capitals and spaces, so these are the same device.</p>
        <div className="mt-4 grid gap-2 text-[14px]">
          <div className="rounded-2xl border border-line px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle">You entered</p>
            <p className="mt-0.5">{entered}</p>
          </div>
          <div className="flex items-center gap-3 rounded-2xl border border-ink/20 bg-canvas px-4 py-3">
            <Smartphone className="size-4 text-muted" />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle">Already in the list</p>
              <p className="mt-0.5 font-medium">{existing.label}</p>
            </div>
          </div>
        </div>
        <p className="mt-4 text-[12px] text-muted">{confirmHint}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="h-10 rounded-full px-4 text-[14px] text-ink-2 hover:bg-black/[0.04]">
            Cancel
          </button>
          <button type="button" autoFocus disabled={pending} onClick={onConfirm} className="h-10 rounded-full bg-ink px-5 text-[14px] font-medium text-white">
            {pending ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
