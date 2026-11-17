"use client";

import { ActionForm, SubmitButton, useFieldErrors } from "@/components/ui/action-form";
import { Field, Input, Textarea } from "@/components/ui/form";
import type { ActionState } from "@/server/actions/tickets";

type Values = { name?: string; mobile?: string; altMobile?: string | null; notes?: string | null };

export function CustomerForm({
  action,
  values = {},
  submitLabel,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  values?: Values;
  submitLabel: string;
}) {
  return (
    <ActionForm action={action} className="flex flex-col gap-4">
      <Fields values={values} />
      <div className="flex justify-end">
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </ActionForm>
  );
}

function Fields({ values }: { values: Values }) {
  const e = useFieldErrors();
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="name" error={e.name}>
          <Input id="name" name="name" defaultValue={values.name} placeholder="Mr Karthick" required />
        </Field>
        <Field label="Mobile number" htmlFor="mobile" error={e.mobile}>
          <Input id="mobile" name="mobile" inputMode="tel" defaultValue={values.mobile} className="font-mono" required />
        </Field>
        <Field label="Alternate number" htmlFor="altMobile" error={e.altMobile} hint="Optional">
          <Input id="altMobile" name="altMobile" inputMode="tel" defaultValue={values.altMobile ?? ""} className="font-mono" />
        </Field>
      </div>
      <Field label="Internal notes" htmlFor="notes" hint="Only staff can see this.">
        <Textarea id="notes" name="notes" defaultValue={values.notes ?? ""} className="min-h-[72px]" />
      </Field>
    </>
  );
}
