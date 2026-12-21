"use client";

import { useState } from "react";
import { useFieldErrors } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui/form";
import { PAYMENT_MODE_LABEL } from "@/lib/job-sheet";
import type { PaymentMode } from "@/lib/payment";
import { cn, rupeesToPaise } from "@/lib/utils";

export type AdvanceValues = { advancePaid?: string; advanceMode?: PaymentMode | null; advanceReference?: string | null };

/** Payment method dropdown, shared by the advance and the final payment. */
export function PaymentMethodSelect(props: Omit<React.ComponentProps<typeof Select>, "children"> & { placeholder?: string }) {
  const { placeholder, ...rest } = props;
  return (
    <Select {...rest}>
      {placeholder && <option value="">{placeholder}</option>}
      {Object.entries(PAYMENT_MODE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </Select>
  );
}

/** Advance amount; once there is one, how it was paid, and the transaction number for UPI. */
export function AdvanceFields({ values, size = "md" }: { values: AdvanceValues; size?: "sm" | "md" }) {
  const e = useFieldErrors();
  const [amount, setAmount] = useState(values.advancePaid ?? "");
  const [mode, setMode] = useState<string>(values.advanceMode ?? "");
  const paid = (rupeesToPaise(amount) ?? 0) > 0;
  const h = size === "sm" ? "h-9" : "h-10";
  return (
    <>
      <Field label="Advance paid (₹)" htmlFor="advancePaid" hint="Optional" error={e.advancePaid}>
        <Input id="advancePaid" name="advancePaid" inputMode="decimal" value={amount} onChange={(x) => setAmount(x.target.value)} placeholder="0" className={cn(h, "tabular-nums")} />
      </Field>
      {paid && (
        <Field label="Payment method" htmlFor="advanceMode" error={e.advanceMode}>
          <PaymentMethodSelect id="advanceMode" name="advanceMode" placeholder="Select" value={mode} onChange={(x) => setMode(x.target.value)} className={h} />
        </Field>
      )}
      {paid && mode === "upi" && (
        <Field label="UPI transaction number" htmlFor="advanceReference" error={e.advanceReference} hint="Optional. The UTR in the customer’s payment app." className="sm:col-span-2">
          <Input id="advanceReference" name="advanceReference" defaultValue={values.advanceReference ?? ""} autoComplete="off" placeholder="e.g. 412345678901" className={cn(h, "font-mono uppercase")} />
        </Field>
      )}
    </>
  );
}
