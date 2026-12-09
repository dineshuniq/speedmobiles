"use client";

import { Trash2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { ActionForm, SubmitButton, useFieldErrors } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui/form";
import { cleanSpec, LABEL_FIELDS, LABEL_LINE, LABEL_PRESETS, labelCopies, layoutLabels, type LabelData, type LabelSpec } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { deleteLabelTemplate, saveLabelTemplate } from "@/server/actions/labels";

const SAMPLE: LabelData = {
  jobId: "ANN-12-2026-0042",
  company: "Speed Mobiles",
  client: "Karthick Raman",
  mobile: "9940166443",
  device: "Apple MacBook Air M2 (Laptop)",
  serial: "C02XK1Y2JGH5",
  problem: "No display after liquid spill, keyboard partly working",
  expected: "12 Dec, 6:00 pm",
  received: "08 Dec, 11:20 am",
  technician: "Arun",
  branch: "Anna Nagar",
};

export type TemplateValues = {
  id?: string;
  branchId: string | null;
  isDefault: boolean;
} & LabelSpec;

/** Scaled preview of the same layout the printer gets. */
export function LabelPreview({ spec, data = SAMPLE, deviceType = "Laptop" }: { spec: LabelSpec; data?: LabelData; deviceType?: string }) {
  const pages = useMemo(() => layoutLabels(spec, data), [spec, data]);
  const copies = labelCopies(spec, deviceType);
  const scale = Math.min(4, 300 / spec.widthMm); // px per mm on screen
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        {pages.map((p) => (
          <div
            key={p.index}
            className="relative overflow-hidden rounded-[3px] bg-white text-black shadow-lift outline outline-1 outline-line"
            style={{ width: spec.widthMm * scale, height: spec.heightMm * scale, fontFamily: "Arial, Helvetica, sans-serif" }}
          >
            {p.elements.map((el, i) =>
              el.kind === "barcode" ? (
                <div
                  key={i}
                  className="absolute"
                  style={{
                    left: el.x * scale, top: el.y * scale, width: el.w * scale, height: el.h * scale,
                    background: "repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 3px,#000 3px 4px,#fff 4px 7px)",
                  }}
                />
              ) : (
                <div key={i} className="absolute" style={{ left: el.x * scale, top: el.y * scale, width: el.w * scale, fontSize: el.fontMm * scale, lineHeight: LABEL_LINE, fontWeight: el.bold ? 700 : 400 }}>
                  {el.lines.map((l, k) => (
                    <div key={k} className="whitespace-nowrap">{l}</div>
                  ))}
                </div>
              ),
            )}
            {p.of > 1 && <span className="absolute right-1 bottom-0.5 text-[9px]">{p.index}/{p.of}</span>}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-muted">
        Sample laptop job → {pages.length} label{pages.length === 1 ? "" : "s"} per set × {copies} {copies === 1 ? "copy" : "copies"}
        {spec.multiLabel === "auto" ? " (auto: 2 for laptops, 1 otherwise; extra labels only if content overflows)" : ""}.
      </p>
    </div>
  );
}

export function LabelTemplateForm({ values, branches, isAdmin }: { values: TemplateValues; branches: { id: string; name: string }[]; isAdmin: boolean }) {
  const [v, setV] = useState(values);
  const spec = useMemo(() => cleanSpec(v), [v]);
  const set = <K extends keyof TemplateValues>(k: K, val: TemplateValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const [deleting, startDelete] = useTransition();

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
      <ActionForm action={saveLabelTemplate.bind(null, v.id ?? null)} className="flex flex-col gap-5">
        <FormFields v={v} set={set} branches={branches} isAdmin={isAdmin} />
        <div className="flex items-center justify-between gap-3">
          {v.id ? (
            <button
              type="button"
              disabled={deleting}
              onClick={() => confirm(`Delete “${v.name}”?`) && startDelete(async () => void (await deleteLabelTemplate(v.id!)))}
              className="inline-flex items-center gap-1.5 text-[13px] text-bad hover:underline"
            >
              <Trash2 className="size-3.5" /> Delete template
            </button>
          ) : <span />}
          <SubmitButton pendingText="Saving…">{v.id ? "Save template" : "Create template"}</SubmitButton>
        </div>
      </ActionForm>
      <div className="lg:sticky lg:top-24 lg:self-start">
        <p className="mb-3 text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Preview</p>
        <LabelPreview spec={spec} />
      </div>
    </div>
  );
}

function FormFields({
  v,
  set,
  branches,
  isAdmin,
}: {
  v: TemplateValues;
  set: <K extends keyof TemplateValues>(k: K, val: TemplateValues[K]) => void;
  branches: { id: string; name: string }[];
  isAdmin: boolean;
}) {
  const e = useFieldErrors();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Template name" error={e.name}>
          <Input name="name" value={v.name} onChange={(x) => set("name", x.target.value)} required />
        </Field>
        <Field label="Applies to" error={e.branchId}>
          <Select name="branchId" value={v.branchId ?? ""} onChange={(x) => set("branchId", x.target.value || null)}>
            {isAdmin && <option value="">All branches</option>}
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
      </div>

      <div>
        <p className="mb-2 text-[13px] font-medium text-ink-2">Label size</p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {LABEL_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => (set("widthMm", p.widthMm), set("heightMm", p.heightMm))}
              className={cn(
                "h-8 rounded-full border px-3 text-[12.5px] font-medium",
                v.widthMm === p.widthMm && v.heightMm === p.heightMm ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-ink/40",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Width (mm)">
            <Input name="widthMm" type="number" min={10} max={120} step={0.5} value={v.widthMm} onChange={(x) => set("widthMm", Number(x.target.value))} />
          </Field>
          <Field label="Height (mm)">
            <Input name="heightMm" type="number" min={10} max={300} step={0.5} value={v.heightMm} onChange={(x) => set("heightMm", Number(x.target.value))} />
          </Field>
          <Field label="Gap (mm)">
            <Input name="gapMm" type="number" min={0} max={10} step={0.5} value={v.gapMm} onChange={(x) => set("gapMm", Number(x.target.value))} />
          </Field>
          <Field label="Printer dpi">
            <Select name="dpi" value={v.dpi} onChange={(x) => set("dpi", Number(x.target.value))}>
              <option value={203}>203 (TTP-450)</option>
              <option value={300}>300</option>
            </Select>
          </Field>
        </div>
      </div>

      <div>
        <p className="mb-2 text-[13px] font-medium text-ink-2">Print on the label</p>
        {e.fields && <p className="mb-2 text-[12px] text-bad">{e.fields[0]}</p>}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {LABEL_FIELDS.map((f) => {
            const on = v.fields.includes(f.key);
            return (
              <label key={f.key} className={cn("flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-[13px]", on ? "border-ink/60 bg-canvas" : "border-line")}>
                <input
                  type="checkbox"
                  name="fields"
                  value={f.key}
                  checked={on}
                  onChange={() => set("fields", on ? v.fields.filter((x) => x !== f.key) : LABEL_FIELDS.map((x) => x.key).filter((k) => k === f.key || v.fields.includes(k)))}
                  className="size-4 accent-[#1d1d1f]"
                />
                {f.label}
              </label>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Labels per job" hint={v.multiLabel === "auto" ? "Laptops get 2 (device + charger); content that doesn’t fit continues on extra labels." : "Always print this many sets."}>
          <Select name="multiLabel" value={v.multiLabel} onChange={(x) => set("multiLabel", x.target.value === "fixed" ? "fixed" : "auto")}>
            <option value="auto">Automatic</option>
            <option value="fixed">Fixed number of copies</option>
          </Select>
        </Field>
        {v.multiLabel === "fixed" && (
          <Field label="Copies">
            <Input name="copies" type="number" min={1} max={6} value={v.copies} onChange={(x) => set("copies", Number(x.target.value))} />
          </Field>
        )}
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-2">
        <input type="checkbox" name="isDefault" checked={v.isDefault} onChange={(x) => set("isDefault", x.target.checked)} className="size-4 accent-[#1d1d1f]" />
        Use as the default for {v.branchId ? "this branch" : "all branches"}
      </label>
    </>
  );
}
