import "server-only";
import { notFound } from "next/navigation";
import { appUrl } from "@/lib/app-url";
import { ticketCaps, type Actor } from "../access";
import { inventoryForTicket } from "./inventory";
import { getTicketDetail, listTechnicians, recentReveals } from "./tickets";

/** Everything a ticket workspace page needs, with access enforced. */
export async function loadWorkspace(actor: Actor, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTicketDetail(id);
  if (!t) notFound();
  const caps = await ticketCaps(actor, t);
  if (!caps.view) notFound();
  const [technicians, reveals, stock] = await Promise.all([
    listTechnicians(t.branchId ? [t.branchId] : null),
    caps.revealCredentials ? recentReveals(id) : [],
    caps.parts ? inventoryForTicket(t) : [],
  ]);
  return { t, caps, technicians, reveals, stock, appUrl: appUrl() };
}
