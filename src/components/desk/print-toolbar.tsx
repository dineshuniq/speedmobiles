"use client";

import { ArrowLeft, Printer } from "lucide-react";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/button";

export function PrintToolbar({ ticketId, auto }: { ticketId: string; auto: boolean }) {
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => window.print(), 400); // let QR/fonts settle
    return () => clearTimeout(t);
  }, [auto]);

  return (
    <div className="no-print mx-auto mb-6 flex w-[194mm] max-w-full items-center justify-between gap-3 px-1">
      <ButtonLink href={`/desk/tickets/${ticketId}`} variant="ghost" size="sm">
        <ArrowLeft className="size-4" /> Back to job sheet
      </ButtonLink>
      <Button size="sm" onClick={() => window.print()}>
        <Printer className="size-4" /> Print
      </Button>
    </div>
  );
}
