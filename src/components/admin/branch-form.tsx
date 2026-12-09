"use client";

import { ActionForm, SubmitButton, useFieldErrors } from "@/components/ui/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { DEFAULT_TERMS } from "@/lib/terms";
import type { ActionState } from "@/server/actions/tickets";

export type BranchValues = {
  name?: string;
  displayName?: string | null;
  addressLine?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  phone?: string | null;
  altPhone?: string | null;
  website?: string | null;
  mapUrl?: string | null;
  termsText?: string | null;
  locationCode?: string | null;
  jobIdReset?: "monthly" | "yearly" | "never";
  jobSheetPrefix?: string;
  jobSheetNextSeq?: number;
  invoicePrefix?: string | null;
  invoiceNextSeq?: number;
  isActive?: boolean;
};

export function BranchForm({ action, values = {}, submitLabel }: { action: (p: ActionState, f: FormData) => Promise<ActionState>; values?: BranchValues; submitLabel: string }) {
  return (
    <ActionForm action={action} className="flex flex-col gap-6">
      <Inner v={values} />
      <div className="flex justify-end">
        <SubmitButton size="lg" pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </ActionForm>
  );
}

function Inner({ v }: { v: BranchValues }) {
  const e = useFieldErrors();
  const f = (name: keyof BranchValues, label: string, props: React.ComponentProps<"input"> = {}, hint?: string) => (
    <Field label={label} htmlFor={name} error={e[name]} hint={hint}>
      <Input id={name} name={name} defaultValue={(v[name] as string | number | null | undefined) ?? ""} {...props} />
    </Field>
  );

  return (
    <>
      <Group title="Branch" description="Shown on the website, status page and printed job sheet header.">
        <div className="grid gap-4 sm:grid-cols-2">
          {f("name", "Branch name", { required: true, placeholder: "Tambaram" }, "Also printed as “Location”.")}
          {f("displayName", "Job sheet header title", { placeholder: "iPhone & iPad Repairs" }, "Leave blank to print “Speed Mobiles”.")}
          <div className="sm:col-span-2">{f("addressLine", "Address", { placeholder: "Opp KVB bank west Tambaram" })}</div>
          {f("city", "City", { placeholder: "Chennai" })}
          <div className="grid grid-cols-2 gap-4">
            {f("state", "State", { placeholder: "Tamil Nadu" })}
            {f("pincode", "PIN code", { inputMode: "numeric", placeholder: "600045" })}
          </div>
          {f("phone", "Mobile", { inputMode: "tel" })}
          {f("altPhone", "Alternate number", { inputMode: "tel" })}
          {f("website", "Website", { placeholder: "speedmobileservice.in" })}
          {f("mapUrl", "Google Maps link", { placeholder: "https://maps.app.goo.gl/…" })}
        </div>
        <label className="mt-5 flex w-fit cursor-pointer items-center gap-2.5 text-[14px]">
          <input type="checkbox" name="isActive" defaultChecked={v.isActive ?? true} className="size-4 accent-[#1d1d1f]" />
          Active — accepting new job sheets and shown on the website
        </label>
      </Group>

      <Group title="Job ID" description="New jobs are numbered LOCATION-MM-YYYY-SEQUENCE, e.g. TBM-12-2026-0007.">
        <div className="grid gap-4 sm:grid-cols-2">
          {f("locationCode", "Location ID", { required: true, maxLength: 10, className: "font-mono uppercase", placeholder: "TBM" }, "2–10 letters / digits, starting with a letter. Unique per branch.")}
          <Field label="Sequence restarts" htmlFor="jobIdReset" error={e.jobIdReset}>
            <Select id="jobIdReset" name="jobIdReset" defaultValue={v.jobIdReset ?? "monthly"}>
              <option value="monthly">Every month (0001 each month)</option>
              <option value="yearly">Every year</option>
              <option value="never">Never (keeps counting)</option>
            </Select>
          </Field>
        </div>
      </Group>

      <Group title="Legacy numbering" description="The old paper-book format PREFIX/NUMBER — used for invoices and as a fallback if a branch has no Location ID.">
        <div className="grid gap-4 sm:grid-cols-2">
          {f("jobSheetPrefix", "Job sheet prefix", { required: true, className: "font-mono uppercase", placeholder: "S1800002026" })}
          {f("jobSheetNextSeq", "Next job sheet number", { type: "number", min: 1, required: true, className: "font-mono" })}
          {f("invoicePrefix", "Invoice prefix", { className: "font-mono uppercase", placeholder: "TBM-INV" })}
          {f("invoiceNextSeq", "Next invoice number", { type: "number", min: 1, className: "font-mono" })}
        </div>
      </Group>

      <Group title="Terms & conditions" description="Printed on every job sheet. One condition per line. Leave blank to use the standard terms.">
        <Textarea
          name="termsText"
          defaultValue={v.termsText ?? ""}
          placeholder={DEFAULT_TERMS.join("\n")}
          className="min-h-[220px] text-[13px]"
        />
      </Group>
    </>
  );
}

function Group({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-line/80 bg-surface p-6 shadow-soft sm:p-7">
      <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
      {description && <p className="mt-0.5 mb-5 text-[13px] text-muted">{description}</p>}
      {children}
    </section>
  );
}
