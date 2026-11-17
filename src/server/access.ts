import "server-only";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { ticketTags, tickets } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import type { Role } from "@/lib/permissions";
import { TECH_STAGES, ALL_STAGES, type TicketStage } from "@/lib/job-sheet";

export type Actor = { id: string; name: string; role: Role; branchId: string | null };

export async function getActor(...allowed: Role[]): Promise<Actor> {
  const s = await requireRole(...allowed);
  return { id: s.user.id, name: s.user.name, role: s.role, branchId: (s.user.branchId as string | null | undefined) ?? null };
}

export type TicketCaps = {
  view: boolean;
  editIntake: boolean;
  stages: TicketStage[]; //   stages this actor may move the job to
  assign: boolean;
  billing: boolean;
  parts: boolean;
  remark: boolean;
  tag: boolean;
  revealCredentials: boolean;
  print: boolean;
};

const NONE: TicketCaps = {
  view: false,
  editIntake: false,
  stages: [],
  assign: false,
  billing: false,
  parts: false,
  remark: false,
  tag: false,
  revealCredentials: false,
  print: false,
};

/**
 * Single source of truth for who may do what on a ticket.
 *  - Admin: everything.
 *  - Front Desk: view all branches (customers walk into either shop); change only own branch.
 *  - Technician: view if assigned, tagged, or the job is unassigned in their branch;
 *    work on it (stages up to Done, remarks, parts, tags, passcode) if assigned or tagged.
 */
export async function ticketCaps(
  actor: Actor,
  t: { id: string; branchId: string; assignedTechnicianId: string | null; closedAt: Date | null },
): Promise<TicketCaps> {
  if (actor.role === "admin") {
    return { view: true, editIntake: true, stages: ALL_STAGES, assign: true, billing: true, parts: true, remark: true, tag: true, revealCredentials: true, print: true };
  }

  if (actor.role === "front_desk") {
    const own = !actor.branchId || actor.branchId === t.branchId;
    if (!own) return { ...NONE, view: true, print: true };
    return { view: true, editIntake: true, stages: ALL_STAGES, assign: true, billing: true, parts: true, remark: true, tag: false, revealCredentials: true, print: true };
  }

  // technician
  const assigned = t.assignedTechnicianId === actor.id;
  const tagged =
    !assigned &&
    !!(await db.query.ticketTags.findFirst({
      where: and(eq(ticketTags.ticketId, t.id), eq(ticketTags.taggedUserId, actor.id)),
      columns: { id: true },
    }));
  const claimable = !t.assignedTechnicianId && (!actor.branchId || actor.branchId === t.branchId);
  if (!assigned && !tagged) return claimable ? { ...NONE, view: true } : NONE;
  const open = !t.closedAt;
  return {
    view: true,
    editIntake: false,
    stages: open ? TECH_STAGES : [],
    assign: false,
    billing: false,
    parts: open,
    remark: true,
    tag: open,
    revealCredentials: open,
    print: false,
  };
}

/** Load a ticket's access-relevant fields and enforce a capability, or 404. */
export async function authorizeTicket(actor: Actor, ticketId: string, need: keyof Omit<TicketCaps, "stages"> = "view") {
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.id, ticketId),
    columns: { id: true, branchId: true, assignedTechnicianId: true, closedAt: true, stage: true },
  });
  if (!t) notFound();
  const caps = await ticketCaps(actor, t);
  if (!caps[need]) throw new Error("You don't have permission to do that on this job sheet.");
  return { ticket: t, caps };
}
