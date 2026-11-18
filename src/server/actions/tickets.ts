"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { branches, customers, ticketEvents, ticketParts, ticketTags, tickets, users } from "@/db/schema";
import {
  ALL_STAGES,
  CLOSED_STAGES,
  STAGE_LABEL,
  WARRANTY_OPTIONS,
  normalizeMobile,
  type TicketStage,
} from "@/lib/job-sheet";
import { decryptSecret, encryptSecret } from "@/lib/secrets";
import { formatINR, fromDateInput, rupeesToPaise } from "@/lib/utils";
import { authorizeTicket, getActor } from "../access";
import { returnPartToStock } from "../services/inventory";
import { claimTicketCore, createTicketCore, parseChecklist, readIntake, upsertCustomer } from "../services/tickets";

export type ActionState = { ok: boolean; message?: string; errors?: Record<string, string[] | undefined> } | null;

const fail = (message: string, errors?: Record<string, string[] | undefined>): ActionState => ({ ok: false, message, errors });
const done = (message: string): ActionState => ({ ok: true, message });

function refresh() {
  revalidatePath("/", "layout");
}

async function guard<T>(fn: () => Promise<T>): Promise<T | ActionState> {
  try {
    return await fn();
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // let redirect()/notFound() through
    console.error(e);
    return fail(e instanceof Error ? e.message : "Something went wrong.");
  }
}

/* ────────────────────────────────────────────────────────────────────────────
 * Customer lookup at the counter
 * ──────────────────────────────────────────────────────────────────────────── */

export async function findCustomerByMobile(mobileInput: string) {
  await getActor("front_desk", "admin");
  const mobile = normalizeMobile(mobileInput);
  if (mobile.length !== 10) return null;
  const c = await db.query.customers.findFirst({
    where: and(eq(customers.mobile, mobile), isNull(customers.deletedAt)),
    columns: { id: true, name: true, altMobile: true },
  });
  if (!c) return null;
  const recent = await db
    .selectDistinctOn([tickets.brand, tickets.deviceType, tickets.model], {
      brand: tickets.brand,
      deviceType: tickets.deviceType,
      model: tickets.model,
      serialNumber: tickets.serialNumber,
      productConfiguration: tickets.productConfiguration,
    })
    .from(tickets)
    .where(eq(tickets.customerId, c.id))
    .limit(4);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(tickets).where(eq(tickets.customerId, c.id));
  return { ...c, ticketCount: n, devices: recent };
}

/* ────────────────────────────────────────────────────────────────────────────
 * Intake
 * ──────────────────────────────────────────────────────────────────────────── */

export async function createTicket(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor("front_desk", "admin");
  const r = await createTicketCore(actor, form);
  if (!r.ok) return r;
  refresh();
  redirect(r.intent === "print" ? `/print/${r.id}?auto=1` : `/desk/tickets/${r.id}`);
}

export async function updateIntake(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor("front_desk", "admin");
  const res = await guard(async () => {
    await authorizeTicket(actor, ticketId, "editIntake");
    const parsed = readIntake(form);
    if (!parsed.success) return fail("Please fix the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
    const d = parsed.data;
    const current = await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId), columns: { branchId: true } });
    d.branchId = current!.branchId; // branch (and job sheet number) are fixed once issued

    await db.transaction(async (tx) => {
      const customerId = await upsertCustomer(tx, d, actor);
      const creds =
        d.credentialsAction === "clear"
          ? { devicePasswordEnc: null, securityPatternEnc: null }
          : d.credentialsAction === "set"
            ? {
                ...(d.devicePassword !== null && { devicePasswordEnc: encryptSecret(d.devicePassword) }),
                ...(d.securityPattern !== null && { securityPatternEnc: encryptSecret(d.securityPattern) }),
              }
            : {};
      await tx
        .update(tickets)
        .set({
          customerId,
          serviceType: d.serviceType,
          brand: d.brand,
          deviceType: d.deviceType,
          model: d.model,
          serialNumber: d.serialNumber,
          productConfiguration: d.productConfiguration,
          condition: d.condition,
          problemReported: d.problemReported,
          preRepairChecklist: parseChecklist(d.checklist),
          expectedDeliveryAt: fromDateInput(d.expectedDelivery),
          estimatedCost: rupeesToPaise(d.estimatedCost),
          advancePaid: rupeesToPaise(d.advancePaid) ?? 0,
          ...creds,
        })
        .where(eq(tickets.id, ticketId));
      await tx.insert(ticketEvents).values({ ticketId, type: "remark", body: "Intake details edited", authorId: actor.id });
    });
    return null;
  });
  if (res) return res as ActionState;
  refresh();
  redirect(`/desk/tickets/${ticketId}`);
}

/* ────────────────────────────────────────────────────────────────────────────
 * Workflow
 * ──────────────────────────────────────────────────────────────────────────── */

function addMonths(d: Date, m: number) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + m);
  return r;
}

export async function setStage(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor();
  const res = await guard(async () => {
    const { ticket, caps } = await authorizeTicket(actor, ticketId, "view");
    const to = String(form.get("stage")) as TicketStage;
    const note = String(form.get("note") ?? "").trim();
    const showCustomer = form.get("showCustomer") === "on";
    if (!ALL_STAGES.includes(to)) return fail("Unknown stage.");
    if (!caps.stages.includes(to)) return fail("You can't move this job to that stage.");
    if (to === ticket.stage && !note) return fail("Pick a different stage or add a note.");

    const now = new Date();
    const full = await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId), columns: { warrantyMonths: true, doneAt: true } });
    const patch: Partial<typeof tickets.$inferInsert> = { stage: to };
    const closing = CLOSED_STAGES.includes(to);
    if (to === "done") patch.doneAt = full?.doneAt ?? now;
    if (!["done", ...CLOSED_STAGES].includes(to)) patch.doneAt = null;
    if (closing) patch.closedAt = now;
    else patch.closedAt = null;
    if (to === "delivered") {
      patch.deliveredAt = now;
      patch.warrantyExpiresAt = full?.warrantyMonths ? addMonths(now, full.warrantyMonths) : null;
    } else {
      patch.deliveredAt = null;
      patch.warrantyExpiresAt = null;
    }

    await db.transaction(async (tx) => {
      await tx.update(tickets).set(patch).where(eq(tickets.id, ticketId));
      if (to !== ticket.stage) {
        await tx.insert(ticketEvents).values({
          ticketId,
          type: "stage_change",
          fromStage: ticket.stage,
          toStage: to,
          body: `${STAGE_LABEL[ticket.stage]} → ${STAGE_LABEL[to]}`,
          authorId: actor.id,
        });
      }
      if (note) {
        await tx.insert(ticketEvents).values({
          ticketId,
          type: "remark",
          visibility: showCustomer ? "customer" : "internal",
          body: note,
          authorId: actor.id,
        });
      }
    });
    return done(`Moved to ${STAGE_LABEL[to]}.`);
  });
  refresh();
  return res as ActionState;
}

export async function assignTechnician(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor("front_desk", "admin");
  const res = await guard(async () => {
    const { ticket } = await authorizeTicket(actor, ticketId, "assign");
    const techId = String(form.get("technicianId") ?? "") || null;
    if (techId === ticket.assignedTechnicianId) return done("No change.");
    const tech = techId
      ? await db.query.users.findFirst({ where: and(eq(users.id, techId), eq(users.role, "technician")), columns: { id: true, name: true } })
      : null;
    if (techId && !tech) return fail("Technician not found.");
    await db.transaction(async (tx) => {
      await tx.update(tickets).set({ assignedTechnicianId: techId }).where(eq(tickets.id, ticketId));
      await tx.insert(ticketEvents).values({
        ticketId,
        type: "assignment",
        body: tech ? `Assigned to ${tech.name}` : "Unassigned",
        authorId: actor.id,
      });
    });
    return done(tech ? `Assigned to ${tech.name}.` : "Unassigned.");
  });
  refresh();
  return res as ActionState;
}

/** Technician picks up an unassigned job from their branch board. */
export async function claimTicket(ticketId: string): Promise<void> {
  const actor = await getActor("technician");
  if (!(await claimTicketCore(actor, ticketId))) return;
  refresh();
  redirect(`/tech/tickets/${ticketId}`);
}

export async function updateBilling(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor("front_desk", "admin");
  const res = await guard(async () => {
    await authorizeTicket(actor, ticketId, "billing");
    const before = await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId) });
    const months = Number(form.get("warrantyMonths") ?? 0);
    if (!WARRANTY_OPTIONS.includes(months as (typeof WARRANTY_OPTIONS)[number])) return fail("Invalid warranty.");
    const estimatedCost = rupeesToPaise(form.get("estimatedCost"));
    const finalAmount = rupeesToPaise(form.get("finalAmount"));
    const advancePaid = rupeesToPaise(form.get("advancePaid")) ?? 0;
    const warrantyNotes = String(form.get("warrantyNotes") ?? "").trim() || null;
    const expectedDeliveryAt = fromDateInput(form.get("expectedDelivery"));

    const changes: string[] = [];
    if (before!.estimatedCost !== estimatedCost) changes.push(`Estimate ${formatINR(before!.estimatedCost)} → ${formatINR(estimatedCost)}`);
    if (before!.finalAmount !== finalAmount) changes.push(`Final amount ${formatINR(finalAmount)}`);
    if (before!.advancePaid !== advancePaid) changes.push(`Advance ${formatINR(advancePaid)}`);
    if ((before!.warrantyMonths ?? 0) !== months) changes.push(months ? `Warranty ${months} months` : "No warranty");

    await db.transaction(async (tx) => {
      await tx
        .update(tickets)
        .set({
          estimatedCost,
          finalAmount,
          advancePaid,
          warrantyMonths: months || null,
          warrantyNotes,
          expectedDeliveryAt,
          ...(before!.deliveredAt && { warrantyExpiresAt: months ? addMonths(before!.deliveredAt, months) : null }),
        })
        .where(eq(tickets.id, ticketId));
      if (changes.length) {
        await tx.insert(ticketEvents).values({ ticketId, type: "estimate_change", body: changes.join(" · "), authorId: actor.id });
      }
    });
    return done("Saved.");
  });
  refresh();
  return res as ActionState;
}

export async function issueInvoice(ticketId: string): Promise<ActionState> {
  const actor = await getActor("front_desk", "admin");
  const res = await guard(async () => {
    const { ticket } = await authorizeTicket(actor, ticketId, "billing");
    const current = await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId), columns: { invoiceNo: true } });
    if (current?.invoiceNo) return fail(`Invoice ${current.invoiceNo} already issued.`);
    return db.transaction(async (tx) => {
      const [b] = await tx
        .update(branches)
        .set({ invoiceNextSeq: sql`${branches.invoiceNextSeq} + 1` })
        .where(and(eq(branches.id, ticket.branchId), sql`${branches.invoicePrefix} is not null`))
        .returning({ prefix: branches.invoicePrefix, seq: sql<number>`${branches.invoiceNextSeq} - 1` });
      if (!b?.prefix) throw new Error("Set an invoice prefix for this branch (Admin → Branches) first.");
      const invoiceNo = `${b.prefix}/${b.seq}`;
      await tx.update(tickets).set({ invoiceNo }).where(eq(tickets.id, ticketId));
      await tx.insert(ticketEvents).values({ ticketId, type: "estimate_change", body: `Invoice ${invoiceNo} issued`, authorId: actor.id });
      return done(`Invoice ${invoiceNo} issued.`);
    });
  });
  refresh();
  return res as ActionState;
}

/* ────────────────────────────────────────────────────────────────────────────
 * Parts used
 * ──────────────────────────────────────────────────────────────────────────── */

export async function addPart(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor();
  const res = await guard(async () => {
    await authorizeTicket(actor, ticketId, "parts");
    const name = String(form.get("name") ?? "").trim();
    const quantity = Math.max(1, Math.min(99, Number(form.get("quantity") ?? 1) || 1));
    if (!name) return fail("Enter the part name.");
    await db.insert(ticketParts).values({ ticketId, name, quantity, unitPrice: rupeesToPaise(form.get("unitPrice")), addedById: actor.id });
    return done("Part added.");
  });
  refresh();
  return res as ActionState;
}

export async function removePart(ticketId: string, partId: string): Promise<void> {
  const actor = await getActor();
  await authorizeTicket(actor, ticketId, "parts");
  await db.transaction(async (tx) => {
    const [part] = await tx
      .delete(ticketParts)
      .where(and(eq(ticketParts.id, partId), eq(ticketParts.ticketId, ticketId)))
      .returning({ inventoryItemId: ticketParts.inventoryItemId, quantity: ticketParts.quantity, ticketId: ticketParts.ticketId });
    if (part) await returnPartToStock(tx, part, actor); // stocked parts go back on the shelf
  });
  refresh();
}

/* ────────────────────────────────────────────────────────────────────────────
 * Remarks & technician tags
 * ──────────────────────────────────────────────────────────────────────────── */

export async function addRemark(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor();
  const res = await guard(async () => {
    const { caps } = await authorizeTicket(actor, ticketId, "remark");
    const body = String(form.get("body") ?? "").trim();
    const visibility = form.get("showCustomer") === "on" ? "customer" : "internal";
    const tagIds = [...new Set(form.getAll("tag").map(String).filter((id) => id && id !== actor.id))];
    const kind = form.get("kind") === "handoff" ? "handoff" : "collaborate";
    if (!body && !tagIds.length) return fail("Write a remark or tag a technician.");
    if (tagIds.length && !caps.tag) return fail("You can't tag technicians on this job.");
    if (kind === "handoff" && tagIds.length > 1) return fail("A handoff goes to exactly one technician.");

    const taggable = tagIds.length
      ? await db.query.users.findMany({
          where: (u, { and, inArray, eq }) => and(inArray(u.id, tagIds), eq(u.role, "technician")),
          columns: { id: true, name: true },
        })
      : [];

    await db.transaction(async (tx) => {
      let eventId: string | null = null;
      if (body) {
        const [ev] = await tx
          .insert(ticketEvents)
          .values({ ticketId, type: "remark", visibility, body, authorId: actor.id })
          .returning({ id: ticketEvents.id });
        eventId = ev.id;
      }
      for (const u of taggable) {
        await tx.insert(ticketTags).values({ ticketId, eventId, taggedUserId: u.id, taggedById: actor.id, kind });
        await tx.insert(ticketEvents).values({
          ticketId,
          type: "tag",
          body: kind === "handoff" ? `Handoff requested to ${u.name}` : `Tagged ${u.name}`,
          authorId: actor.id,
        });
      }
    });
    return done(taggable.length ? `Saved and tagged ${taggable.map((u) => u.name).join(", ")}.` : "Remark added.");
  });
  refresh();
  return res as ActionState;
}

/** Tagged technician acknowledges a tag; accepting a handoff reassigns the job. */
export async function acknowledgeTag(tagId: string, accept: boolean): Promise<void> {
  const actor = await getActor("technician");
  const tag = await db.query.ticketTags.findFirst({ where: and(eq(ticketTags.id, tagId), eq(ticketTags.taggedUserId, actor.id)) });
  if (!tag || tag.acknowledgedAt) return;
  await db.transaction(async (tx) => {
    await tx.update(ticketTags).set({ acknowledgedAt: new Date() }).where(eq(ticketTags.id, tagId));
    if (tag.kind === "handoff") {
      if (accept) {
        await tx.update(tickets).set({ assignedTechnicianId: actor.id }).where(eq(tickets.id, tag.ticketId));
        await tx.insert(ticketEvents).values({ ticketId: tag.ticketId, type: "assignment", body: `${actor.name} accepted the handoff`, authorId: actor.id });
      } else {
        await tx.insert(ticketEvents).values({ ticketId: tag.ticketId, type: "tag", body: `${actor.name} declined the handoff`, authorId: actor.id });
      }
    }
  });
  refresh();
}

/* ────────────────────────────────────────────────────────────────────────────
 * Sensitive: device password / pattern
 * ──────────────────────────────────────────────────────────────────────────── */

export async function revealCredentials(ticketId: string): Promise<{ password: string | null; pattern: string | null; error?: string }> {
  const actor = await getActor();
  try {
    await authorizeTicket(actor, ticketId, "revealCredentials");
  } catch {
    return { password: null, pattern: null, error: "You don't have access to this device's passcode." };
  }
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.id, ticketId),
    columns: { devicePasswordEnc: true, securityPatternEnc: true, credentialsPurgedAt: true },
  });
  if (!t || t.credentialsPurgedAt) return { password: null, pattern: null, error: "Passcode was erased after delivery." };
  await db.insert(ticketEvents).values({ ticketId, type: "credential_viewed", body: "Viewed device password / pattern", authorId: actor.id });
  return { password: decryptSecret(t.devicePasswordEnc), pattern: decryptSecret(t.securityPatternEnc) };
}
