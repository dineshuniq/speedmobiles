import type { Metadata } from "next";
import { TicketWorkspace } from "@/components/ticket/ticket-workspace";
import { getActor } from "@/server/access";
import { DESK_ROLES } from "@/lib/permissions";
import { loadWorkspace } from "@/server/queries/workspace";

export const metadata: Metadata = { title: "Job sheet" };

export default async function DeskTicketPage({ params }: PageProps<"/desk/tickets/[id]">) {
  const { id } = await params;
  const actor = await getActor(...DESK_ROLES);
  const data = await loadWorkspace(actor, id);
  return <TicketWorkspace {...data} actor={actor} backHref="/desk/tickets" />;
}
