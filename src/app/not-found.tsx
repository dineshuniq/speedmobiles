import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-full flex-1 flex-col items-center justify-center bg-canvas px-4 py-20 text-center">
      <Logo height={40} />
      <p className="mt-12 font-mono text-[13px] text-subtle">404</p>
      <h1 className="mt-2 text-[28px] font-semibold tracking-[-0.025em]">This page isn’t available.</h1>
      <p className="mt-2 max-w-sm text-[15px] text-muted">
        It may have moved, or you may not have access to it.
      </p>
      <div className="mt-8 flex gap-3">
        <ButtonLink href="/">Go home</ButtonLink>
        <ButtonLink href="/status" variant="secondary">Check service status</ButtonLink>
      </div>
    </div>
  );
}
