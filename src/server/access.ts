import "server-only";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { ticketTags, tickets, userBranches } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import type { Role } from "@/lib/permissions";
import { CLOSED_STAGES, DESK_STAGES, TECH_TRANSITIONS, type TicketStage } from "@/lib/job-sheet";

/**
 * The signed-in staff member.
 *  - branchId:  primary (home) branch, used as the default in forms.
 *  - branchIds: every branch they are scoped to; null = all branches (Admin).
 */
export type Actor = { id: string; name: string; role: Role; branchId: string | null; branchIds: string[] | null };

/** All branches a user is assigned to (primary + user_branches). Deduped per request. */
export const branchIdsFor = cache(async (userId: string, primary: string | null): Promise<string[]> => {
  const rows = await db.select({ branchId: userBranches.branchId }).from(userBranches).where(eq(userBranches.userId, userId));
  return [...new Set([...(primary ? [primary] : []), ...rows.map((r) => r.branchId)])];
});

export async function actorFromUser(u: { id: string; name: string; role?: string | null; branchId?: string | null }): Promise<Actor> {
  const role = (u.role ?? "technician") as Role;
  const branchId = u.branchId ?? null;
  return { id: u.id, name: u.name, role, branchId, branchIds: role === "admin" ? null : await branchIdsFor(u.id, branchId) };
}

export async function getActor(...allowed: Role[]): Promise<Actor> {
  const s = await requireRole(...allowed);
  return actorFromUser({ id: s.user.id, name: s.user.name, role: s.role, branchId: (s.user.branchId as string | null | undefined) ?? null });
}

/** Is this branch inside the actor's scope? */
export const inScope = (actor: Actor, branchId: string | null | undefined) => actor.branchIds === null || (!!branchId && actor.branchIds.includes(branchId));

/** Branch filter for list queries: null = no restriction. An empty list matches nothing. */
export const scopeOf = (actor: Actor): string[] | null => actor.branchIds;

/** Restrict a requested branch filter to what the actor may see. */
export function scopedBranches(actor: Actor, requested?: string | null): string[] | null {
  if (requested && requested !== "all") return inScope(actor, requested) ? [requested] : [];
  return actor.branchIds;
}

export const canSupervise = (actor: Actor) => actor.role === "admin" || actor.role === "manager";
export const isDesk = (actor: Actor) => actor.role === "admin" || actor.role === "manager" || actor.role === "front_desk";

export type TicketCaps = {
  view: boolean;
  editIntake: boolean;
  stages: TicketStage[]; //   stages this actor may move the job to
  /** Technician moves need an Action & Proof log entry. */
  proofRequired: boolean;
  /** Job is waiting at the QA desk and locked for the technician. */
  qaLocked: boolean;
  /** May approve / reject the QA check. */
  qa: boolean;
  /** May collect the payment (UPI / cash counter). */
  payment: boolean;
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
  proofRequired: false,
  qaLocked: false,
  qa: false,
  payment: false,
  assign: false,
  billing: false,
  parts: false,
  remark: false,
  tag: false,
  revealCredentials: false,
  print: false,
};

type CapTicket = { id: string; branchId: string; assignedTechnicianId: string | null; closedAt: Date | null; stage: TicketStage };

/**
 * Single source of truth for who may do what on a ticket.
 *  - Admin: everything, every branch.
 *  - Manager / Front Desk: everything at the counter, but only in their branch(es).
 *    Nobody can mark a job Done directly — only a QA approval does that.
 *  - Technician: view if assigned, tagged, or the job is unassigned in their branch;
 *    work on it through proof-gated moves while it is with them. Sending it to
 *    Quality check locks it until the QA desk approves or returns it.
 */
export async function ticketCaps(actor: Actor, t: CapTicket): Promise<TicketCaps> {
  const open = !t.closedAt && !CLOSED_STAGES.includes(t.stage);
  const atQa = t.stage === "quality_check";

  if (actor.role !== "technician") {
    if (!inScope(actor, t.branchId)) return NONE;
    return {
      view: true,
      editIntake: true,
      // Delivered only after QA has passed the job (Done); an unrepaired device goes back as Returned.
      stages: t.stage === "done" || t.stage === "delivered" ? DESK_STAGES : DESK_STAGES.filter((s) => s !== "delivered"),
      proofRequired: false,
      qaLocked: atQa,
      qa: atQa,
      payment: open,
      assign: true,
      billing: true,
      parts: true,
      remark: true,
      tag: false,
      revealCredentials: true,
      print: true,
    };
  }

  // technician
  const assigned = t.assignedTechnicianId === actor.id;
  const tagged =
    !assigned &&
    !!(await db.query.ticketTags.findFirst({
      where: and(eq(ticketTags.ticketId, t.id), eq(ticketTags.taggedUserId, actor.id)),
      columns: { id: true },
    }));
  const claimable = open && !t.assignedTechnicianId && inScope(actor, t.branchId);
  if (!assigned && !tagged) return claimable ? { ...NONE, view: true } : NONE;
  const working = open && !atQa && t.stage !== "done";
  return {
    ...NONE,
    view: true,
    stages: working ? TECH_TRANSITIONS[t.stage] : [],
    proofRequired: true,
    qaLocked: atQa,
    parts: working,
    remark: true,
    tag: working,
    revealCredentials: working,
  };
}

/** Load a ticket's access-relevant fields and enforce a capability, or 404. */
export async function authorizeTicket(actor: Actor, ticketId: string, need: keyof Omit<TicketCaps, "stages" | "proofRequired" | "qaLocked"> = "view") {
  if (!/^[0-9a-f-]{36}$/i.test(ticketId)) notFound();
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.id, ticketId),
    columns: { id: true, branchId: true, assignedTechnicianId: true, closedAt: true, stage: true, createdById: true, jobSheetNo: true },
  });
  if (!t) notFound();
  const caps = await ticketCaps(actor, t);
  if (!caps.view) notFound();
  if (!caps[need]) {
    if (need !== "view" && caps.qaLocked && actor.role === "technician") throw new Error("This job is with the QA desk — it’s locked until QA approves or returns it.");
    throw new Error("You don't have permission to do that on this job sheet.");
  }
  return { ticket: t, caps };
}
