"use client";

import { useState } from "react";
import { ActionForm, SubmitButton, useFieldErrors } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { INVENTORY_CATEGORIES, PART_GRADES } from "@/lib/inventory";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/server/actions/tickets";

export type ItemValues = {
  branchId?: string;
  kind?: "component" | "device";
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
          <Select id="category" name="category" defaultValue={v.category ?? (kind === "device" ? "Device" : "Screen")}>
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
        <div className="sm:col-span-2">
          {f("compatibleWith", "Fits devices", { placeholder: "iPhone 13, iPhone 13 Pro" }, "Technicians see matching parts first for these models.")}
        </div>
        {f("costPrice", "Cost price ₹", { inputMode: "decimal", placeholder: "2,400" })}
        {f("sellPrice", "Selling price ₹", { inputMode: "decimal", placeholder: "3,800" }, "Used as the price when fitted on a job.")}
        {isNew && f("initialQuantity", "Opening stock", { type: "number", min: 0, defaultValue: "0" } as React.ComponentProps<"input">)}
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

export function StockAdjustForm({ action }: { action: (p: ActionState, f: FormData) => Promise<ActionState> }) {
  const [reason, setReason] = useState<"stock_in" | "adjustment">("stock_in");
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-col gap-3">
      <input type="hidden" name="reason" value={reason} />
      <div className="flex rounded-full bg-black/[0.05] p-1 text-[13px]">
        {(
          [
            ["stock_in", "Receive stock"],
            ["adjustment", "Correct count"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setReason(k)} className={cn("h-8 flex-1 rounded-full font-medium", reason === k ? "bg-surface text-ink shadow-sm" : "text-muted")}>
            {l}
          </button>
        ))}
      </div>
      <Field label={reason === "stock_in" ? "Quantity received" : "Change (+ or −)"} htmlFor="change" hint={reason === "adjustment" ? "e.g. −1 for a damaged part" : undefined}>
        <Input id="change" name="change" type="number" required placeholder={reason === "stock_in" ? "10" : "-1"} className="font-mono" />
      </Field>
      <Input name="note" placeholder={reason === "stock_in" ? "Supplier / invoice (optional)" : "Reason (optional)"} />
      <SubmitButton variant="secondary" pendingText="Updating…">{reason === "stock_in" ? "Add to stock" : "Apply correction"}</SubmitButton>
    </ActionForm>
  );
}
