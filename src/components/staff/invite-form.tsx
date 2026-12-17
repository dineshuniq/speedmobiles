"use client";

import { useActionState, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { createAdminFromInvite } from "@/server/actions/admin-invite";

export function InviteForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(createAdminFromInvite.bind(null, token), null);
  const [show, setShow] = useState(false);

  if (state?.done)
    return (
      <div role="status">
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Your account is ready</h1>
        <p className="mt-2 text-[14px] text-muted">
          Sign in as <span className="font-medium text-ink">{state.done}</span> with the password you just chose. This link won’t work again.
        </p>
        <ButtonLink href="/login" size="lg" className="mt-7 w-full">
          Sign in
        </ButtonLink>
      </div>
    );

  return (
    <>
      <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Create your admin account</h1>
      <p className="mt-1 text-[14px] text-muted">You’ll use this username and password on the website and in the staff app.</p>
      <form action={action} className="mt-7 flex flex-col gap-4">
        <Field label="Username" htmlFor="username" error={state?.errors?.username}>
          <Input id="username" name="username" defaultValue={state?.fields?.username} autoCapitalize="none" spellCheck={false} autoComplete="username" required maxLength={120} className="h-11" />
        </Field>
        <Field label="Name" htmlFor="name" error={state?.errors?.name}>
          <Input id="name" name="name" defaultValue={state?.fields?.name} autoComplete="name" required maxLength={80} className="h-11" />
        </Field>
        <Field label="Password" hint="At least 8 characters." htmlFor="password" error={state?.errors?.password}>
          <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={128} className="h-11" />
        </Field>
        <label className="flex items-center gap-2 text-[13px] text-muted">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password
        </label>
        {state?.message && <p role="alert" className="rounded-xl bg-bad-soft px-3.5 py-2.5 text-[13px] text-bad">{state.message}</p>}
        <Button type="submit" size="lg" disabled={pending} className="mt-2 w-full">
          {pending ? "Creating…" : "Create account"}
        </Button>
      </form>
    </>
  );
}
