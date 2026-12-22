"use client";

import { useState } from "react";
import { DeviceMultiPicker } from "@/components/desk/device-picker";
import { ActionForm, SubmitButton, useFieldErrors } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { INVENTORY_CATEGORIES, PART_GRADES } from "@/lib/inventory";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/server/actions/tickets";

export type ItemValues = {
  branchId?: string;
  kind?: "component" | "device";
  /** Device models the part fits; the first is its main one. */
  fits?: { id: string; label: string }[];
  name?: string;
  category?: string;
  brand?: string | null;
  compatibleWith?: string | null;
  grade?: string | null;
  sku?: string | null;
  location?: string | null;
  costPrice?: string;
  sellPrice?: string;
  reorderLevel?: number;
  notes?: string | null;
};

export function InventoryItemForm({
  action,
  branches,
  values = {},
  isNew,
}: {
  action: (p: ActionState, f: FormData) => Promise<ActionState>;
  branches: { id: string; name: string }[];
  values?: ItemValues;
  isNew?: boolean;
}) {
  return (
    <ActionForm action={action} className="flex flex-col gap-5">
      <Fields v={values} branches={branches} isNew={isNew} />
      <div className="flex justify-end">
        <SubmitButton size="lg" pendingText="Saving…">{isNew ? "Add to inventory" : "Save changes"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

function Fields({ v, branches, isNew }: { v: ItemValues; branches: { id: string; name: string }[]; isNew?: boolean }) {
  const e = useFieldErrors();
  const [kind, setKind] = useState(v.kind ?? "component");
  const [fits, setFits] = useState(v.fits ?? []);
  const f = (name: keyof ItemValues | "initialQuantity", label: string, props: React.ComponentProps<"input"> = {}, hint?: string) => (
    <Field label={label} htmlFor={name} error={e[name]} hint={hint}>
      <Input id={name} name={name} defaultValue={(v[name as keyof ItemValues] as string | number | null | undefined) ?? ""} {...props} />
    </Field>
  );
  return (
    <>
      <input type="hidden" name="kind" value={kind} />
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            { k: "component", l: "Component", d: "Screens, batteries, ports — fitted on jobs" },
            { k: "device", l: "Device", d: "Phones, tablets, laptops for sale or loan" },
          ] as const
        ).map((o) => (
          <button
            key={o.k}
            type="button"
            onClick={() => setKind(o.k)}
            className={cn("rounded-2xl border p-4 text-left transition-colors", kind === o.k ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink/40")}
          >
            <p className="text-[14px] font-semibold">{o.l}</p>
            <p className={cn("mt-0.5 text-[12px]", kind === o.k ? "text-white/70" : "text-muted")}>{o.d}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">{f("name", "Name", { required: true, placeholder: kind === "device" ? "iPhone 11 64GB (refurbished)" : "iPhone 13 display (OLED)" })}</div>
        <Field label="Category" htmlFor="category" error={e.category}>
          <Select id="category" name="category" defaultValue={v.category ?? (kind === "device" ? "Device" : "Display")}>
            {INVENTORY_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Branch" htmlFor="branchId" error={e.branchId}>
          <Select id="branchId" name="branchId" defaultValue={v.branchId ?? branches[0]?.id}>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
        {f("brand", "Brand", { placeholder: "Apple" })}
        <Field label="Grade" htmlFor="grade" error={e.grade} hint="Optional">
          <Select id="grade" name="grade" defaultValue={v.grade ?? ""}>
            <option value="">—</option>
            {PART_GRADES.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </Select>
        </Field>
        <Field
          label={kind === "component" ? "Fits these device models" : "Device model"}
          error={e.deviceModelIds}
          className="sm:col-span-2"
          hint={
            kind === "component"
              ? "Add every model it fits (a battery for iPhone 12 and iPhone 12 Pro). Jobs for those models see it first. Optional for accessories. Not in the list? Add it from the search."
              : "The handset this stock entry is."
          }
        >
          <input type="hidden" name="deviceModelsSent" value="1" />
          <DeviceMultiPicker value={fits} onChange={setFits} invalid={!!e.deviceModelIds} />
        </Field>
        {f("costPrice", "Cost price ₹", { inputMode: "decimal", placeholder: "2,400" })}
        {f("sellPrice", "Selling price ₹", { inputMode: "decimal", placeholder: "3,800" }, "Used as the price when fitted on a job.")}
        {isNew && f("initialQuantity", "Opening stock", { type: "number", min: 0, max: 500, defaultValue: "0" } as React.ComponentProps<"input">)}
        {isNew && f("batchNo" as keyof ItemValues, "Batch number", { className: "font-mono uppercase", placeholder: "B-2612-01" }, "Required with opening stock.")}
        {isNew && f("supplier" as keyof ItemValues, "Supplier", { placeholder: "Mobile Parts Co." })}
        {f("reorderLevel", "Low-stock alert at", { type: "number", min: 0 }, "Flag the item when stock falls to this.")}
        {f("location", "Shelf / bin", { placeholder: "Drawer A3" })}
        {f("sku", "SKU / code", { className: "font-mono uppercase", placeholder: "IP13-OLED" })}
      </div>
      <Field label="Notes" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={v.notes ?? ""} placeholder="Supplier, warranty on the part…" className="min-h-[64px]" />
      </Field>
    </>
  );
}

/** Receive stock: every unit gets a unique product code (scanned, typed or generated) and the batch. */
export function ReceiveStockForm({ action, defaultWarranty }: { action: (p: ActionState, f: FormData) => Promise<ActionState>; defaultWarranty?: number | null }) {
  const e = useFieldErrors();
  const [qty, setQty] = useState("1");
  const [codes, setCodes] = useState("");
  const n = codes.split(/[\n,;]+/).map((c) => c.trim()).filter(Boolean).length;
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Quantity" error={e.quantity}>
          <Input name="quantity" type="number" min={1} max={500} required value={qty} onChange={(ev) => setQty(ev.target.value)} className="font-mono" />
        </Field>
        <Field label="Batch number" error={e.batchNo}>
          <Input name="batchNo" required placeholder="B-2612-01" className="font-mono uppercase" />
        </Field>
        <Field label="Supplier">
          <Input name="supplier" placeholder="Supplier name" />
        </Field>
        <Field label="Purchase date">
          <Input name="purchaseDate" type="date" />
        </Field>
        <Field label="Supplier warranty (months)">
          <Input name="warrantyMonths" type="number" min={0} max={60} defaultValue={defaultWarranty ?? ""} />
        </Field>
        <Field label="Cost each ₹">
          <Input name="costPrice" inputMode="decimal" placeholder="2,400" />
        </Field>
      </div>
      <Field
        label="Product codes"
        error={e.productCodes}
        hint={n ? `${n} of ${qty || 0} entered${Number(qty) > n ? " — the rest get generated codes" : ""}` : "Scan or type one per line. Leave blank to generate unique codes."}
      >
        <Textarea name="productCodes" value={codes} onChange={(ev) => setCodes(ev.target.value)} placeholder={"SM-DSP-000101\nSM-DSP-000102"} className="min-h-[72px] font-mono uppercase" />
      </Field>
      <Input name="note" placeholder="Invoice / note (optional)" />
      <SubmitButton variant="secondary" pendingText="Receiving…">Receive into stock</SubmitButton>
    </ActionForm>
  );
}

/** Correct the count down (damage, loss). Oldest traced units are written off. */
export function WriteOffForm({ action }: { action: (p: ActionState, f: FormData) => Promise<ActionState> }) {
  const e = useFieldErrors();
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-col gap-3">
      <Field label="Units to write off" error={e.quantity}>
        <Input name="quantity" type="number" min={1} required placeholder="1" className="font-mono" />
      </Field>
      <Field label="Reason (optional)" error={e.note}>
        <Input name="note" placeholder="Damaged in handling, missing at count…" />
      </Field>
      <SubmitButton variant="secondary" pendingText="Saving…">Write off</SubmitButton>
    </ActionForm>
  );
}

/** Move units to another branch: a count (oldest first) or scanned product codes. */
export function MoveStockForm({ action, branches, max }: { action: (p: ActionState, f: FormData) => Promise<ActionState>; branches: { id: string; name: string }[]; max: number }) {
  const e = useFieldErrors();
  const [codes, setCodes] = useState("");
  const n = codes.split(/[\n,;]+/).map((c) => c.trim()).filter(Boolean).length;
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-col gap-3">
      <Field label="Move to" error={e.toBranchId}>
        <Select name="toBranchId" defaultValue={branches.length === 1 ? branches[0].id : ""}>
          {branches.length > 1 && <option value="">Choose a branch</option>}
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </Select>
      </Field>
      <Field label="Units" hint={n ? `The ${n} scanned code${n === 1 ? "" : "s"} below will move.` : `${max} in stock here. Oldest units go first.`} error={e.quantity}>
        <Input name="quantity" type="number" min={1} max={Math.max(1, max)} defaultValue={1} className="font-mono" />
      </Field>
      <Field label="Product codes (optional)" hint="Scan or type one per line to move those exact units.">
        <Textarea name="productCodes" value={codes} onChange={(ev) => setCodes(ev.target.value)} placeholder="SM2612-7K3QX9" className="min-h-[60px] font-mono uppercase" />
      </Field>
      <Input name="note" placeholder="Note (optional)" />
      <SubmitButton variant="secondary" pendingText="Moving…">Move units</SubmitButton>
    </ActionForm>
  );
}
