"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { ActionForm, SubmitButton, useFieldErrors } from "@/components/ui/action-form";
import { Field, Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/server/actions/tickets";

type Values = { name?: string; email?: string; phone?: string | null; role?: string; branchId?: string | null; branchIds?: string[] };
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
  const [primary, setPrimary] = useState(v.branchId ?? v.branchIds?.[0] ?? branches[0]?.id ?? "");
  const [picked, setPicked] = useState<string[]>(() => [...new Set([primary, ...(v.branchIds ?? [])].filter(Boolean))]);
  const toggle = (id: string) =>
    setPicked((xs) => {
      const next = xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id];
      // The home branch must stay ticked; if it was unticked, the next ticked branch becomes home.
      if (!next.includes(primary)) setPrimary(next[0] ?? "");
      return next;
    });
  return (
    <>
      <Field label="Role" error={e.role}>
        <input type="hidden" name="role" value={role} />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[
            { v: "manager", l: "Manager", d: "Supervises desk & technicians, QA, stock, analytics" },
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
        <Field label="Email (sign-in)" htmlFor="email" error={e.email}>
          <Input id="email" name="email" type="email" defaultValue={v.email} autoComplete="off" required />
        </Field>
        <Field label="Mobile" htmlFor="phone" error={e.phone} hint="Optional">
          <Input id="phone" name="phone" inputMode="tel" defaultValue={v.phone ?? ""} className="font-mono" />
        </Field>
      </div>
      <Field
        label="Branches"
        error={e.branchIds ?? e.branchId}
        hint={role === "manager" ? "A manager supervises every branch ticked here." : "They can see and work on jobs at every branch ticked here."}
      >
        <input type="hidden" name="branchId" value={primary} />
        <div className="overflow-hidden rounded-2xl border border-line">
          {branches.length > 1 && (
            <label className="flex cursor-pointer items-center gap-3 border-b border-line bg-canvas/60 px-4 py-2.5 text-[13px] font-medium text-ink-2">
              <input
                type="checkbox"
                checked={picked.length === branches.length}
                ref={(el) => {
                  if (el) el.indeterminate = picked.length > 0 && picked.length < branches.length;
                }}
                onChange={() => {
                  const all = picked.length === branches.length;
                  setPicked(all ? [primary].filter(Boolean) : branches.map((b) => b.id));
                }}
                className="size-4 accent-[var(--color-ink)]"
              />
              All branches ({picked.length} of {branches.length} ticked)
            </label>
          )}
          <ul className="divide-y divide-line">
            {branches.map((b) => {
              const on = picked.includes(b.id);
              const home = b.id === primary;
              return (
                <li key={b.id} className="flex items-center gap-3 px-4 py-2.5">
                  <label className="flex flex-1 cursor-pointer items-center gap-3 text-[14px]">
                    <input type="checkbox" name="branchIds" value={b.id} checked={on} onChange={() => toggle(b.id)} className="size-4 accent-[var(--color-ink)]" />
                    {b.name}
                  </label>
                  {on &&
                    (home ? (
                      <span className="rounded-full bg-ink px-2.5 py-0.5 text-[11px] font-semibold text-white">Home branch</span>
                    ) : (
                      <button type="button" onClick={() => setPrimary(b.id)} className="text-[12px] text-muted hover:text-ink">
                        Make home
                      </button>
                    ))}
                </li>
              );
            })}
          </ul>
        </div>
      </Field>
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
