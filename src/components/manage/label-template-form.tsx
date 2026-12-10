"use client";

import { Trash2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { TestPrintButton } from "@/components/labels/test-print";
import { ActionForm, SubmitButton, useFieldErrors } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui/form";
import { cleanSpec, LABEL_FIELDS, LABEL_LINE, LABEL_PRESETS, LABEL_ROTATIONS, labelCopies, layoutLabels, MAX_SHEET_WIDTH_MM, packSheets, SHEET_LAYOUTS, sheetSize, turnedSheet, turnTransform, type LabelData, type LabelSpec } from "@/lib/labels";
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

/** Scaled preview of the same sheets the printer gets (labels across / down included). */
export function LabelPreview({ spec, data = SAMPLE, deviceType = "Laptop" }: { spec: LabelSpec; data?: LabelData; deviceType?: string }) {
  const pages = useMemo(() => layoutLabels(spec, data), [spec, data]);
  const copies = labelCopies(spec, deviceType);
  const sheets = useMemo(() => packSheets(spec, pages, copies), [spec, pages, copies]);
  const sheet = sheetSize(spec);
  const turned = turnedSheet(spec);
  const scale = Math.min(4, 320 / turned.widthMm, 420 / turned.heightMm); // px per mm on screen
  const per = spec.labelsAcross * spec.labelsDown;
  return (
    <div>
      <div className="flex flex-col gap-3">
        {sheets.map((sh, si) => (
          <div key={si} className="relative rounded-[3px] bg-canvas outline outline-1 outline-line-strong" style={{ width: turned.widthMm * scale, height: turned.heightMm * scale }}>
            <div className="absolute top-0 left-0 origin-top-left" style={{ width: sh.widthMm * scale, height: sh.heightMm * scale, transform: turnTransform(spec.rotation, sh.widthMm * scale, sh.heightMm * scale, "px") }}>
            {sh.slots.map((slot, k) => (
              <div
                key={k}
                className="absolute overflow-hidden rounded-[2px] bg-white text-black shadow-[0_0_0_1px_rgba(0,0,0,0.08)]"
                style={{ left: slot.x * scale, top: slot.y * scale, width: spec.widthMm * scale, height: spec.heightMm * scale, fontFamily: "Arial, Helvetica, sans-serif" }}
              >
                {slot.page.elements.map((el, i) =>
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
                      {el.lines.map((l, j) => (
                        <div key={j} className="whitespace-nowrap">{l}</div>
                      ))}
                    </div>
                  ),
                )}
                {slot.page.of > 1 && <span className="absolute right-1 bottom-0.5 text-[9px]">{slot.page.index}/{slot.page.of}</span>}
              </div>
            ))}
            </div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-muted">
        Sample laptop job → {pages.length} label{pages.length === 1 ? "" : "s"} per set × {copies} {copies === 1 ? "copy" : "copies"}
        {per > 1 ? ` on ${sheets.length} sheet${sheets.length === 1 ? "" : "s"} of ${per}` : ""}. Sheet {round(sheet.widthMm)} × {round(sheet.heightMm)} mm{spec.rotation ? `, turned ${spec.rotation}°` : ""}.
        {spec.multiLabel === "auto" ? " Auto: 2 sets for laptops, 1 otherwise; extra labels only if content overflows." : ""}
      </p>
    </div>
  );
}

const round = (n: number) => Math.round(n * 10) / 10;

export function LabelTemplateForm({ values, branches, isAdmin }: { values: TemplateValues; branches: { id: string; name: string }[]; isAdmin: boolean }) {
  const [v, setV] = useState(values);
  const spec = useMemo(() => cleanSpec(v), [v]);
  const set = <K extends keyof TemplateValues>(k: K, val: TemplateValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const [deleting, startDelete] = useTransition();

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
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
      <div className="xl:sticky xl:top-24 xl:self-start">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">Preview</p>
          <TestPrintButton spec={spec} data={SAMPLE} />
        </div>
        <LabelPreview spec={spec} />
        <p className="mt-2 text-[12px] text-muted">
          The test prints one set with the settings on this page, even before you save. In the print dialog pick a paper size that matches
          the sheet and Portrait layout.
        </p>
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
          <Field label="Gap between sheets (mm)">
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
        <p className="mb-2 text-[13px] font-medium text-ink-2">Print angle</p>
        <input type="hidden" name="rotation" value={v.rotation} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Print angle">
          {LABEL_ROTATIONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={v.rotation === r}
              onClick={() => set("rotation", r)}
              className={cn(
                "inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[12.5px] font-medium",
                v.rotation === r ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-ink/40",
              )}
            >
              <span className="inline-block text-[13px] leading-none font-semibold" style={{ transform: `rotate(${r}deg)` }} aria-hidden>A</span>
              {r === 0 ? "Normal" : r === 180 ? "Upside down" : r === 90 ? "90° right" : "90° left"}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-muted">If labels come out sideways or upside down, turn them here and print a test label.</p>
      </div>

      <SheetLayoutFields v={v} set={set} />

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

/** Labels per physical sheet: side by side (Left/Right) and stacked (Top/Bottom). */
function SheetLayoutFields({ v, set }: { v: TemplateValues; set: <K extends keyof TemplateValues>(k: K, val: TemplateValues[K]) => void }) {
  const across = v.labelsAcross ?? 1;
  const down = v.labelsDown ?? 1;
  const width = across * v.widthMm + (across - 1) * (v.colGapMm ?? 2);
  return (
    <div>
      <p className="mb-2 text-[13px] font-medium text-ink-2">Labels on each sheet</p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {SHEET_LAYOUTS.map((l) => (
          <button
            key={l.key}
            type="button"
            onClick={() => (set("labelsAcross", l.across), set("labelsDown", l.down))}
            className={cn("inline-flex h-8 items-center gap-2 rounded-full border px-3 text-[12.5px] font-medium", across === l.across && down === l.down ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-ink/40")}
          >
            <span className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${l.across}, 6px)` }} aria-hidden>
              {Array.from({ length: l.across * l.down }, (_, i) => <span key={i} className="h-[5px] w-[6px] rounded-[1px] bg-current opacity-70" />)}
            </span>
            {l.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Across (left/right)">
          <Input name="labelsAcross" type="number" min={1} max={4} value={across} onChange={(x) => set("labelsAcross", Number(x.target.value))} />
        </Field>
        <Field label="Down (top/bottom)">
          <Input name="labelsDown" type="number" min={1} max={6} value={down} onChange={(x) => set("labelsDown", Number(x.target.value))} />
        </Field>
        <Field label="Space across (mm)">
          <Input name="colGapMm" type="number" min={0} max={10} step={0.5} value={v.colGapMm ?? 2} onChange={(x) => set("colGapMm", Number(x.target.value))} />
        </Field>
        <Field label="Space down (mm)">
          <Input name="rowGapMm" type="number" min={0} max={10} step={0.5} value={v.rowGapMm ?? 2} onChange={(x) => set("rowGapMm", Number(x.target.value))} />
        </Field>
      </div>
      <p className={cn("mt-2 text-[12px]", width > MAX_SHEET_WIDTH_MM ? "text-bad" : "text-muted")}>
        {width > MAX_SHEET_WIDTH_MM
          ? `${round(width)} mm is wider than the printer takes (${MAX_SHEET_WIDTH_MM} mm); fewer labels across will be used.`
          : "Width and height above are one label. Text size adjusts to each label automatically."}
      </p>
    </div>
  );
}
