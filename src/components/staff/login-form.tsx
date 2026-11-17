"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { authClient } from "@/lib/auth-client";

export function LoginForm({ next, denied }: { next: string; denied: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(
    denied ? "Your account doesn't have access to that area, or it has been deactivated." : null,
  );
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    if (denied) await authClient.signOut();
    const { error } = await authClient.signIn.email({
      email: String(f.get("email")),
      password: String(f.get("password")),
    });
    if (error) {
      setPending(false);
      setError(error.status === 403 ? "This account has been deactivated. Please contact your administrator." : "Incorrect email or password.");
      return;
    }
    router.replace(denied ? "/dashboard" : next);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="username" required autoFocus className="h-11" />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-11" />
      </Field>
      {error && <p role="alert" className="rounded-xl bg-bad-soft px-3.5 py-2.5 text-[13px] text-bad">{error}</p>}
      <Button type="submit" size="lg" disabled={pending} className="mt-2 w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
