"use client";

import { ArrowRight } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { lookupJobSheet, type LookupState } from "@/server/actions/status";
import { cn } from "@/lib/utils";

export function StatusLookupForm({ defaultNo = "", notice, compact }: { defaultNo?: string; notice?: string; compact?: boolean }) {
  const [state, action, pending] = useActionState<LookupState, FormData>(lookupJobSheet, null);
  const message = state?.message ?? notice;

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <div className={cn("grid gap-4", !compact && "sm:grid-cols-[1fr_150px]")}>
        <Field label="Job sheet number" htmlFor="no">
          <Input
            id="no"
            name="no"
            defaultValue={state?.fields?.no ?? defaultNo}
            placeholder="S1800002026/1767"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            className="h-12 font-mono text-[15px] tracking-wide"
          />
        </Field>
        <Field label="Last 4 digits of your mobile" htmlFor="last4">
          <Input
            id="last4"
            name="last4"
            defaultValue={state?.fields?.last4}
            inputMode="numeric"
            pattern="\d{4}"
            maxLength={4}
            placeholder="••••"
            autoComplete="off"
            required
            className="h-12 font-mono text-[15px] tracking-[0.3em]"
          />
        </Field>
      </div>
      {message && (
        <p role="alert" className="rounded-xl bg-bad-soft px-3.5 py-2.5 text-[13px] text-bad">
          {message}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending ? "Checking…" : "Check status"}
        {!pending && <ArrowRight className="size-4" />}
      </Button>
      <p className="text-center text-[12px] text-muted">
        Tip: scan the QR code on your job sheet to skip this step.
      </p>
    </form>
  );
}
