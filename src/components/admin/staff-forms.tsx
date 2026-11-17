"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { ActionForm, SubmitButton, useFieldErrors } from "@/components/ui/action-form";
import { Field, Input, Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/server/actions/tickets";

type Values = { name?: string; email?: string; phone?: string | null; role?: string; branchId?: string | null };
type Branch = { id: string; name: string };

export function StaffForm({
  action,
  branches,
  values = {},
  withPassword,
  submitLabel,
}: {
  action: (p: ActionState, f: FormData) => Promise<ActionState>;
  branches: Branch[];
  values?: Values;
  withPassword?: boolean;
  submitLabel: string;
}) {
  return (
    <ActionForm action={action} className="flex flex-col gap-4">
      <Fields v={values} branches={branches} withPassword={withPassword} />
      <div className="flex justify-end">
        <SubmitButton pendingText="Saving…">{submitLabel}</SubmitButton>
      </div>
    </ActionForm>
  );
}

function Fields({ v, branches, withPassword }: { v: Values; branches: Branch[]; withPassword?: boolean }) {
  const e = useFieldErrors();
  const [role, setRole] = useState(v.role ?? "technician");
  return (
    <>
      <Field label="Role" error={e.role}>
        <input type="hidden" name="role" value={role} />
        <div className="grid grid-cols-2 gap-2">
          {[
            { v: "front_desk", l: "Front Desk", d: "Intake, customers, billing, delivery" },
            { v: "technician", l: "Technician", d: "Repairs, status, remarks, tags" },
          ].map((r) => (
            <button
              key={r.v}
              type="button"
              onClick={() => setRole(r.v)}
              className={cn(
                "rounded-2xl border p-4 text-left transition-colors",
                role === r.v ? "border-ink bg-ink text-white" : "border-line bg-surface hover:border-ink/40",
              )}
            >
              <p className="text-[14px] font-semibold">{r.l}</p>
              <p className={cn("mt-0.5 text-[12px]", role === r.v ? "text-white/70" : "text-muted")}>{r.d}</p>
            </button>
          ))}
        </div>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="name" error={e.name}>
          <Input id="name" name="name" defaultValue={v.name} required />
        </Field>
        <Field label="Branch" htmlFor="branchId" error={e.branchId}>
          <Select id="branchId" name="branchId" defaultValue={v.branchId ?? branches[0]?.id}>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Email (sign-in)" htmlFor="email" error={e.email}>
          <Input id="email" name="email" type="email" defaultValue={v.email} autoComplete="off" required />
        </Field>
        <Field label="Mobile" htmlFor="phone" error={e.phone} hint="Optional">
          <Input id="phone" name="phone" inputMode="tel" defaultValue={v.phone ?? ""} className="font-mono" />
        </Field>
      </div>
      {withPassword && <PasswordField />}
    </>
  );
}

function PasswordField() {
  const e = useFieldErrors();
  const [value, setValue] = useState("");
  const generate = () => {
    const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    const a = crypto.getRandomValues(new Uint32Array(12));
    setValue(Array.from(a, (n) => chars[n % chars.length]).join(""));
  };
  return (
    <Field label="Temporary password" htmlFor="password" error={e.password} hint="At least 8 characters. Share it with the staff member privately.">
      <div className="flex gap-2">
        <Input id="password" name="password" value={value} onChange={(ev) => setValue(ev.target.value)} autoComplete="new-password" className="font-mono" />
        <button type="button" onClick={generate} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 text-[13px] text-ink-2 hover:border-ink/40">
          <RefreshCw className="size-3.5" /> Generate
        </button>
      </div>
    </Field>
  );
}

export function ResetPasswordForm({ action }: { action: (p: ActionState, f: FormData) => Promise<ActionState> }) {
  return (
    <ActionForm action={action} resetOnSuccess className="flex flex-col gap-3">
      <PasswordField />
      <div className="flex justify-end">
        <SubmitButton size="sm" variant="secondary" pendingText="Updating…">Set new password</SubmitButton>
      </div>
    </ActionForm>
  );
}
