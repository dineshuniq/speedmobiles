import type { Metadata } from "next";
import { ClaimButton } from "@/components/tech/tech-buttons";
import { TicketWorkspace } from "@/components/ticket/ticket-workspace";
import { getActor } from "@/server/access";
import { loadWorkspace } from "@/server/queries/workspace";

export const metadata: Metadata = { title: "Job sheet" };

export default async function TechTicketPage({ params }: PageProps<"/tech/tickets/[id]">) {
  const { id } = await params;
  const actor = await getActor("technician");
  const data = await loadWorkspace(actor, id);
  const claimable = !data.t.assignedTechnicianId && !data.t.closedAt && !data.caps.remark;

  return (
    <>
      {claimable && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-info/20 bg-info-soft px-5 py-3.5 text-[14px] text-info">
          This job is unassigned. Pick it up to update status, add remarks and see the device password.
          <ClaimButton ticketId={data.t.id} />
        </div>
      )}
      <TicketWorkspace {...data} actor={actor} backHref="/tech" />
    </>
  );
}
