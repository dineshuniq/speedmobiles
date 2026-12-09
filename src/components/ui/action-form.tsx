"use client";

import { createContext, useActionState, useContext, useRef, useTransition } from "react";
import type { ActionState } from "@/server/actions/tickets";
import { Button } from "./button";
import { FormMessage } from "./form";

const PendingCtx = createContext(false);
const StateCtx = createContext<ActionState>(null);

/** Latest result of the enclosing ActionForm (for placing the message yourself with hideMessage). */
export function useActionResult() {
  return useContext(StateCtx);
}
const ErrorsCtx = createContext<Record<string, string[] | undefined> | undefined>(undefined);

/** Field-level errors from the enclosing ActionForm. */
export function useFieldErrors() {
  return useContext(ErrorsCtx) ?? {};
}

/**
 * Form bound to a server action returning ActionState. Submits via onSubmit so
 * inputs are NOT auto-reset on validation errors (React 19 resets form-action
 * forms); pass resetOnSuccess to clear after a successful submit.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
  hideMessage,
  confirm,
  autoComplete,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  hideMessage?: boolean;
  confirm?: string;
  /** "off" on forms holding customer data (intake), so the browser never offers the staff member's own. */
  autoComplete?: "off" | "on";
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, run, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await action(prev, fd);
    if (r?.ok && resetOnSuccess) ref.current?.reset();
    return r;
  }, null);
  const [, startTransition] = useTransition();

  return (
    <PendingCtx.Provider value={pending}>
    <StateCtx.Provider value={state}>
    <ErrorsCtx.Provider value={state?.errors}>
      <form
        ref={ref}
        className={className}
        autoComplete={autoComplete}
        onSubmit={(e) => {
          e.preventDefault();
          if (confirm && !window.confirm(confirm)) return;
          const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
          startTransition(() => run(fd));
        }}
        aria-busy={pending}
      >
        <fieldset disabled={pending} className="contents">
          {children}
        </fieldset>
        {!hideMessage && state?.message && (
          <div className="mt-3">
            <FormMessage state={state} />
          </div>
        )}
      </form>
    </ErrorsCtx.Provider>
    </StateCtx.Provider>
    </PendingCtx.Provider>
  );
}

export function SubmitButton({
  children,
  pendingText,
  ...props
}: React.ComponentProps<typeof Button> & { pendingText?: string }) {
  const pending = useContext(PendingCtx);
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}
