"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { acknowledgeTag, claimTicket } from "@/server/actions/tickets";

export function ClaimButton({ ticketId }: { ticketId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(() => claimTicket(ticketId))}>
      {pending ? "Picking up…" : "Pick up"}
    </Button>
  );
}

export function AckButtons({ tagId, handoff }: { tagId: string; handoff: boolean }) {
  const [pending, start] = useTransition();
  if (!handoff) {
    return (
      <Button size="sm" variant="subtle" disabled={pending} onClick={() => start(() => acknowledgeTag(tagId, true))}>
        Mark as seen
      </Button>
    );
  }
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(() => acknowledgeTag(tagId, false))}>
        Decline
      </Button>
      <Button size="sm" disabled={pending} onClick={() => start(() => acknowledgeTag(tagId, true))}>
        Accept handoff
      </Button>
    </div>
  );
}
