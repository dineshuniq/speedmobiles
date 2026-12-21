import "server-only";
/**
 * Job workflow rules shared by the web and the mobile API.
 *  - Technician moves are proof-gated: each writes an Action & Proof log entry (blanks become “No information”). A part
 *    replacement logged with it is deducted from stock in the same transaction.
 *  - Quality check locks the job for the technician and routes it to the QA desk
 *    (the job's creator + the branch managers are notified).
 *  - Only a QA approval marks a job Done (stamps qa_completed_by/at). A rejection needs
 *    a reason, reopens the job to the technician (In repair) and notifies them.
 *  - Delivery needs the balance collected: UPI with a transaction ID, or cash counted
 *    by denomination.
 */
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { payments, qaReviews, ticketEvents, ticketParts, ticketWorkLogs, tickets, users } from "@/db/schema";
import { CASH_NOTES, CLOSED_STAGES, NO_INFO, QA_CHECKS, STAGE_LABEL, type TicketStage } from "@/lib/job-sheet";
import { UPI_REF } from "@/lib/payment";
import { shortDevice } from "@/lib/devices";
import { formatINR } from "@/lib/utils";
import { authorizeTicket, type Actor } from "../access";
import { deductForTicketTx, StockError } from "./inventory";
import { branchManagers, notify } from "./notifications";
import { parseChecks } from "./tickets";

export type Result = { ok: boolean; message: string; errors?: Record<string, string[] | undefined> };
const fail = (message: string, errors?: Result["errors"]): Result => ({ ok: false, message, errors });

const addMonths = (d: Date, m: number) => {
  const r = new Date(d);
  r.setMonth(r.getMonth() + m);
  return r;
};

/** What the customer still owes (paise). advancePaid accumulates every collected payment. */
export function balanceDue(t: { finalAmount: number | null; estimatedCost: number | null; advancePaid: number }) {
  return Math.max(0, (t.finalAmount ?? t.estimatedCost ?? 0) - t.advancePaid);
}

export const workLogSchema = z.object({
  action: z.string().trim().transform((v) => v || NO_INFO),
  proof: z.string().trim().transform((v) => v || NO_INFO),
  itemId: z
    .string()
    .trim()
    .transform((v) => v || null)
    .nullable()
    .optional(),
  productCode: z
    .string()
    .trim()
    .transform((v) => v || null)
    .nullable()
    .optional(),
});
export type WorkLogInput = z.input<typeof workLogSchema>;

export type MoveInput = { to?: TicketStage | null; note?: string | null; showCustomer?: boolean; workLog?: WorkLogInput | null };

/**
 * Move a job (or, with no `to`, just log work). Technicians must attach a work log;
 * desk roles may add one optionally.
 */
export async function moveStageCore(actor: Actor, ticketId: string, input: MoveInput): Promise<Result> {
  const { ticket, caps } = await authorizeTicket(actor, ticketId, "view");
  const to = input.to ?? null;
  const note = input.note?.trim() ?? "";
  const moving = !!to && to !== ticket.stage;

  if (to && to !== ticket.stage && !caps.stages.includes(to)) {
    if (to === "done") return fail("Only a QA approval can mark a job Done — send it to Quality check.");
    if (caps.qaLocked && actor.role === "technician") return fail("This job is with the QA desk — it’s locked until QA approves or returns it.");
    return fail(`You can’t move this job from ${STAGE_LABEL[ticket.stage]} to ${STAGE_LABEL[to]}.`);
  }
  if (!moving && !note && !input.workLog && !caps.proofRequired) return fail("Pick a different stage or add a note.");

  let log: z.infer<typeof workLogSchema> | null = null;
  if (input.workLog || caps.proofRequired) {
    if (caps.proofRequired && !caps.parts) return fail(caps.qaLocked ? "This job is with the QA desk — it’s locked until QA approves or returns it." : "You can’t work on this job right now.");
    const p = workLogSchema.safeParse(input.workLog ?? { action: "", proof: "" });
    if (!p.success) return fail("Complete the Action & Proof log first.", z.flattenError(p.error).fieldErrors);
    log = p.data;
  }

  const full = (await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId) }))!;
  if (to === "delivered" && moving) {
    if (full.finalAmount == null && full.estimatedCost == null) return fail("Add the price before handing over. Enter 0 if there is no charge.");
    const due = balanceDue(full);
    if (due > 0) return fail(`Collect the balance of ${formatINR(due, { decimals: true })} (Complete payment) before handing over.`);
  }

  const now = new Date();
  const patch: Partial<typeof tickets.$inferInsert> = {};
  if (moving && to) {
    patch.stage = to;
    const closing = CLOSED_STAGES.includes(to);
    if (!["done", ...CLOSED_STAGES].includes(to)) patch.doneAt = null;
    patch.closedAt = closing ? now : null;
    if (to === "delivered") {
      patch.deliveredAt = now;
      patch.warrantyExpiresAt = full.warrantyMonths ? addMonths(now, full.warrantyMonths) : null;
    } else {
      patch.deliveredAt = null;
      patch.warrantyExpiresAt = null;
    }
  }

  try {
    await db.transaction(async (tx) => {
      let partId: string | null = null;
      if (log?.itemId) {
        const r = await deductForTicketTx(tx, actor, { id: ticketId, branchId: ticket.branchId }, log.itemId, 1, log.productCode);
        partId = r.partIds[0] ?? null;
      }
      if (moving) {
        const [u] = await tx
          .update(tickets)
          .set(patch)
          .where(and(eq(tickets.id, ticketId), eq(tickets.stage, ticket.stage))) // someone else moved it meanwhile → abort
          .returning({ id: tickets.id });
        if (!u) throw new StockError("This job was just updated by someone else — refresh and try again.");
        if (to === "delivered") {
          await tx
            .update(ticketParts)
            .set({ warrantyExpiresAt: sql`case when ${ticketParts.warrantyMonths} > 0 then ${now.toISOString()}::timestamptz + make_interval(months => ${ticketParts.warrantyMonths}) else null end` })
            .where(eq(ticketParts.ticketId, ticketId));
        }
      }
      if (log) {
        await tx.insert(ticketWorkLogs).values({
          ticketId,
          action: log.action,
          proof: log.proof,
          fromStage: ticket.stage,
          toStage: moving ? to : null,
          ticketPartId: partId,
          authorId: actor.id,
        });
        await tx.insert(ticketEvents).values({ ticketId, type: "work_log", body: log.action === NO_INFO && log.proof === NO_INFO ? NO_INFO : `${log.action} — ${log.proof}`, authorId: actor.id });
      }
      if (moving && to) {
        await tx.insert(ticketEvents).values({
          ticketId,
          type: to === "quality_check" ? "qa_requested" : "stage_change",
          fromStage: ticket.stage,
          toStage: to,
          body: to === "quality_check" ? `${STAGE_LABEL[ticket.stage]} → Quality check · sent to the QA desk` : `${STAGE_LABEL[ticket.stage]} → ${STAGE_LABEL[to]}`,
          authorId: actor.id,
        });
        if (to === "quality_check") {
          const creator = full.createdById ? await tx.query.users.findFirst({ where: eq(users.id, full.createdById), columns: { id: true, role: true } }) : null;
          const managers = await branchManagers(tx, ticket.branchId);
          await notify(tx, [creator && creator.role !== "technician" ? creator.id : null, ...managers].filter((id) => id !== actor.id), {
            ticketId,
            kind: "qa_requested",
            title: `QA check: ${full.jobSheetNo}`,
            body: `${shortDevice(full)} is ready for quality check${log ? ` — ${log.action}` : ""}.`,
          });
        }
      }
      if (note) {
        await tx.insert(ticketEvents).values({ ticketId, type: "remark", visibility: input.showCustomer ? "customer" : "internal", body: note, authorId: actor.id });
      }
    });
  } catch (e) {
    if (e instanceof StockError) return fail(e.message);
    throw e;
  }
  if (moving && to) return { ok: true, message: to === "quality_check" ? "Sent to the QA desk." : `Moved to ${STAGE_LABEL[to]}.` };
  return { ok: true, message: log ? "Work logged." : "Note added." };
}

/* ── QA desk ─────────────────────────────────────────────────────────────── */

export type QaInput = { result: "approved" | "rejected"; checklist: string; reason?: string | null };

export async function qaDecisionCore(actor: Actor, ticketId: string, input: QaInput): Promise<Result> {
  const { ticket } = await authorizeTicket(actor, ticketId, "qa");
  if (ticket.stage !== "quality_check") return fail("This job isn’t waiting for QA.");
  const checklist = parseChecks(input.checklist, QA_CHECKS);
  let reason = input.reason?.trim() ?? "";
  const full = (await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId), columns: { jobSheetNo: true, brand: true, deviceType: true, model: true, assignedTechnicianId: true, doneAt: true } }))!;

  if (input.result === "approved") {
    const failed = checklist.filter((c) => c.result === "not_working");
    if (checklist.find((c) => c.key === "repair_verified")?.result !== "working") return fail("Confirm the reported problem is fixed before approving.", { checklist: ["Required."] });
    if (failed.length) reason ||= NO_INFO;
  } else {
    reason ||= NO_INFO;
  }

  const faulty = checklist.filter((c) => c.result === "not_working").map((c) => c.label);
  const faults = faulty.length ? ` · Not working: ${faulty.join(", ")}` : "";
  const now = new Date();
  await db.transaction(async (tx) => {
    const approved = input.result === "approved";
    const to: TicketStage = approved ? "done" : "in_repair";
    const [u] = await tx
      .update(tickets)
      .set(approved ? { stage: to, doneAt: full.doneAt ?? now, qaCompletedById: actor.id, qaCompletedAt: now } : { stage: to, doneAt: null })
      .where(and(eq(tickets.id, ticketId), eq(tickets.stage, "quality_check")))
      .returning({ id: tickets.id });
    if (!u) throw new Error("This job was just updated by someone else — refresh and try again.");
    await tx.insert(qaReviews).values({ ticketId, result: input.result, checklist, reason: reason || null, reviewerId: actor.id });
    await tx.insert(ticketEvents).values({
      ticketId,
      type: approved ? "qa_approved" : "qa_rejected",
      fromStage: "quality_check",
      toStage: to,
      body: approved ? `QA approved by ${actor.name}${reason ? ` — ${reason}` : ""}${faults} · Done` : `QA returned to technician: ${reason}${faults}`,
      authorId: actor.id,
    });
    await notify(tx, [full.assignedTechnicianId], {
      ticketId,
      kind: approved ? "qa_approved" : "qa_rejected",
      title: approved ? `QA passed: ${full.jobSheetNo}` : `Returned from QA: ${full.jobSheetNo}`,
      body: approved ? `${shortDevice(full)} is ready for pickup.` : `${reason}${faults}`,
    });
  });
  return { ok: true, message: input.result === "approved" ? "QA approved — job is Done and ready for pickup." : "Returned to the technician’s queue." };
}

/* ── Payment ─────────────────────────────────────────────────────────────── */

export type PaymentInput = { mode: "upi" | "cash"; reference?: string | null; notes?: Record<string, number>; coins?: number | null };

export async function collectPaymentCore(actor: Actor, ticketId: string, input: PaymentInput): Promise<Result & { change?: number }> {
  await authorizeTicket(actor, ticketId, "payment");
  if (input.mode !== "upi" && input.mode !== "cash") return fail("Choose the mode of payment: UPI or Cash.", { mode: ["Required."] });
  const t = (await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId), columns: { finalAmount: true, estimatedCost: true, advancePaid: true, jobSheetNo: true } }))!;
  const due = balanceDue(t);
  if (due <= 0) return fail("Nothing to collect — the bill is fully paid.");

  let values: typeof payments.$inferInsert = { ticketId, amount: due, mode: input.mode, receivedById: actor.id };
  let body: string;
  let change = 0;
  if (input.mode === "upi") {
    const ref = (input.reference ?? "").trim().toUpperCase();
    if (ref && !UPI_REF.test(ref)) return fail("Check the UPI transaction number: 6 to 35 letters or digits.", { reference: ["6 to 35 letters or digits."] });
    values = { ...values, reference: ref || null };
    body = `Payment ${formatINR(due, { decimals: true })} by UPI · Ref ${ref || NO_INFO}`;
  } else {
    const denominations = CASH_NOTES.map((note) => ({ note, count: Math.max(0, Math.floor(Number(input.notes?.[String(note)] ?? 0)) || 0) })).filter((d) => d.count > 0);
    const coins = Math.max(0, Math.round(Number(input.coins ?? 0) * 100) || 0); // rupees → paise
    const tendered = denominations.reduce((a, d) => a + d.note * d.count * 100, 0) + coins;
    if (tendered < due) return fail(`Cash counted is ${formatINR(tendered, { decimals: true })} — ${formatINR(due - tendered, { decimals: true })} short of ${formatINR(due, { decimals: true })}.`, { cash: ["Short."] });
    change = tendered - due;
    values = { ...values, denominations, coins, tendered, changeGiven: change };
    body = `Payment ${formatINR(due, { decimals: true })} in cash · received ${formatINR(tendered, { decimals: true })}${change ? `, change ${formatINR(change, { decimals: true })}` : ""}`;
  }

  await db.transaction(async (tx) => {
    // Only apply if the amount owed hasn't changed underneath us.
    const [u] = await tx
      .update(tickets)
      .set({ advancePaid: sql`${tickets.advancePaid} + ${due}`, paidAt: new Date() })
      .where(and(eq(tickets.id, ticketId), eq(tickets.advancePaid, t.advancePaid)))
      .returning({ id: tickets.id });
    if (!u) throw new Error("The bill changed while you were collecting — refresh and try again.");
    await tx.insert(payments).values(values);
    await tx.insert(ticketEvents).values({ ticketId, type: "payment", body, authorId: actor.id });
  });
  return { ok: true, message: change ? `Paid. Give back ${formatINR(change, { decimals: true })} change.` : "Payment complete.", change };
}

/** Per-component customer warranty (months) for replaced parts. */
export async function setPartWarrantiesCore(actor: Actor, ticketId: string, months: Record<string, number>) {
  await authorizeTicket(actor, ticketId, "billing");
  const t = (await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId), columns: { deliveredAt: true } }))!;
  const entries = Object.entries(months).filter(([id, m]) => /^[0-9a-f-]{36}$/i.test(id) && Number.isInteger(m) && m >= 0 && m <= 60);
  if (!entries.length) return;
  await db.transaction(async (tx) => {
    for (const [partId, m] of entries) {
      await tx
        .update(ticketParts)
        .set({ warrantyMonths: m || null, warrantyExpiresAt: t.deliveredAt && m ? addMonths(t.deliveredAt, m) : null })
        .where(and(eq(ticketParts.id, partId), eq(ticketParts.ticketId, ticketId)));
    }
  });
}
