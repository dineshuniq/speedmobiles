"use client";

import { Combine, Pencil, Plus, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Card, EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { deleteDeviceModel, mergeDeviceModel } from "@/server/actions/devices";
import { DeviceEditor } from "./device-editor";

type Row = { id: string; brand: string; deviceType: string; model: string; label: string; items: number; units: number; jobs: number };

/** Settings → Device models: add, rename, merge duplicates, delete unused. */
export function DeviceAdmin({ rows, all, filtered }: { rows: Row[]; all: { id: string; label: string }[]; filtered: boolean }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [merging, setMerging] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const done = (text: string) => {
    setNotice({ ok: true, text });
    setAdding(false);
    setEditing(null);
    setMerging(null);
    router.refresh();
  };

  // Group by brand so a long list stays scannable.
  const brands = [...new Set(rows.map((r) => r.brand))];

  return (
    <div className="flex flex-col gap-5">
      <Card className="p-5">
        {adding ? (
          <>
            <p className="mb-3 text-[15px] font-semibold">Add a device</p>
            <DeviceEditor
              onCancel={() => setAdding(false)}
              onSaved={(d) => done(`${d.label} added.`)}
              onUseExisting={(d) => {
                setAdding(false);
                setNotice({ ok: true, text: `Nothing added: ${d.label} is already in the list.` });
              }}
            />
          </>
        ) : (
          <button type="button" onClick={() => (setAdding(true), setNotice(null))} className="inline-flex items-center gap-2 text-[14px] font-medium text-ink-2 hover:text-ink">
            <Plus className="size-4" /> Add a device
          </button>
        )}
      </Card>

      {notice && (
        <p className={cn("flex items-center justify-between rounded-2xl px-4 py-2.5 text-[13px]", notice.ok ? "bg-ok/10 text-ok" : "bg-bad/10 text-bad")}>
          {notice.text}
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss"><X className="size-4" /></button>
        </p>
      )}

      {!rows.length ? (
        <Card><EmptyState title={filtered ? "No device matches" : "No devices yet"} description={filtered ? undefined : "Devices are also added from intake and inventory."} /></Card>
      ) : (
        brands.map((brand) => (
          <Card key={brand} className="overflow-hidden">
            <p className="border-b border-line/80 bg-canvas/60 px-5 py-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">{brand}</p>
            <ul className="divide-y divide-line/80">
              {rows.filter((r) => r.brand === brand).map((r) => (
                <li key={r.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium">{r.label}</p>
                      <p className="text-[12px] text-muted">
                        {r.deviceType} · {r.model}
                      </p>
                    </div>
                    <Link href={`/manage/inventory?device=${r.id}`} className="text-[12px] text-ink-2 hover:underline">
                      {r.items} part{r.items === 1 ? "" : "s"} · {r.units} in stock
                    </Link>
                    <span className="w-16 text-right text-[12px] text-muted">{r.jobs} job{r.jobs === 1 ? "" : "s"}</span>
                    <div className="flex gap-1">
                      <IconBtn label="Rename" onClick={() => (setEditing(editing === r.id ? null : r.id), setMerging(null))}><Pencil className="size-4" /></IconBtn>
                      <IconBtn label="Merge into another device" onClick={() => (setMerging(merging === r.id ? null : r.id), setEditing(null))}><Combine className="size-4" /></IconBtn>
                      <IconBtn
                        label="Delete"
                        disabled={pending}
                        onClick={() => {
                          if (!confirm(`Delete ${r.label}?`)) return;
                          start(async () => {
                            const res = await deleteDeviceModel(r.id);
                            if (res.ok) done(res.message);
                            else setNotice({ ok: false, text: res.message });
                          });
                        }}
                      >
                        <Trash2 className="size-4" />
                      </IconBtn>
                    </div>
                  </div>
                  {editing === r.id && (
                    <div className="mt-3 rounded-2xl bg-canvas p-4">
                      <DeviceEditor id={r.id} initial={r} onCancel={() => setEditing(null)} onSaved={(d) => done(`Saved as ${d.label}.`)} />
                    </div>
                  )}
                  {merging === r.id && (
                    <MergeBox
                      from={r}
                      options={all.filter((o) => o.id !== r.id)}
                      pending={pending}
                      onCancel={() => setMerging(null)}
                      onMerge={(into) =>
                        start(async () => {
                          const res = await mergeDeviceModel(r.id, into);
                          if (res.ok) done(res.message);
                          else setNotice({ ok: false, text: res.message });
                        })
                      }
                    />
                  )}
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}
    </div>
  );
}

function IconBtn({ label, children, ...p }: React.ComponentProps<"button"> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className="grid size-8 place-items-center rounded-full text-muted hover:bg-black/[0.05] hover:text-ink" {...p}>
      {children}
    </button>
  );
}

function MergeBox({ from, options, pending, onCancel, onMerge }: { from: Row; options: { id: string; label: string }[]; pending: boolean; onCancel: () => void; onMerge: (into: string) => void }) {
  const [into, setInto] = useState("");
  const picker = useRef<HTMLSelectElement>(null);
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-2xl bg-canvas p-4">
      <p className="text-[13px] text-ink-2">
        Merge <strong>{from.label}</strong> into another entry. Its {from.items} stock item(s) and {from.jobs} job(s) move across, then it is removed.
      </p>
      <div className="flex flex-wrap gap-2">
        <select ref={picker} value={into} onChange={(e) => setInto(e.target.value)} className="h-10 min-w-[240px] flex-1 rounded-xl border border-line bg-surface px-3 text-[14px]">
          <option value="">Choose the device to keep…</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
        <button type="button" onClick={onCancel} className="h-10 rounded-full px-4 text-[13px] text-muted hover:text-ink">Cancel</button>
        <button
          type="button"
          disabled={pending}
          onClick={() => !into ? picker.current?.focus() : confirm(`Merge ${from.label} into ${options.find((o) => o.id === into)?.label}? This can't be undone.`) && onMerge(into)}
          className="h-10 rounded-full bg-ink px-4 text-[13px] font-medium text-white"
        >
          Merge
        </button>
      </div>
    </div>
  );
}
