"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { branches, customers, payments, ticketEvents, ticketParts, ticketTags, tickets } from "@/db/schema";
import { WARRANTY_OPTIONS, normalizeMobile, type TicketStage } from "@/lib/job-sheet";
import { DESK_ROLES } from "@/lib/permissions";
import { decryptSecret, encryptSecret } from "@/lib/secrets";
import { formatINR, rupeesToPaise } from "@/lib/utils";
import { authorizeTicket, getActor } from "../access";
import { findOrCreateDeviceModel, searchDeviceModels } from "../services/devices";
import { returnPartToStock } from "../services/inventory";
import { markNotificationsRead, notify } from "../services/notifications";
import { claimTicketCore, createTicketCore, deliveryAt, parseChecklist, readIntake, techWorksAt, upsertCustomer } from "../services/tickets";
import { collectPaymentCore, moveStageCore, qaDecisionCore, setPartWarrantiesCore, type Result } from "../services/workflow";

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

const fromResult = (r: Result): ActionState => ({ ok: r.ok, message: r.message, errors: r.errors });
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/* ────────────────────────────────────────────────────────────────────────────
 * Customer lookup at the counter
 * ──────────────────────────────────────────────────────────────────────────── */

export async function findCustomerByMobile(mobileInput: string) {
  await getActor(...DESK_ROLES);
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
      deviceModelId: tickets.deviceModelId,
      serialNumber: tickets.serialNumber,
      productConfiguration: tickets.productConfiguration,
    })
    .from(tickets)
    .where(eq(tickets.customerId, c.id))
    .limit(4);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(tickets).where(eq(tickets.customerId, c.id));
  return { ...c, ticketCount: n, devices: recent };
}

/** Device catalogue autocomplete for intake and inventory. */
export async function findDevices(q: string) {
  await getActor(...DESK_ROLES, "technician");
  return searchDeviceModels(q, 10);
}

/* ────────────────────────────────────────────────────────────────────────────
 * Intake
 * ──────────────────────────────────────────────────────────────────────────── */

export async function createTicket(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor(...DESK_ROLES);
  const r = await createTicketCore(actor, form);
  if (!r.ok) return r;
  refresh();
  redirect(r.intent === "print" ? `/print/${r.id}?auto=1` : r.intent === "label" ? `/print/label/${r.id}?auto=1` : `/desk/tickets/${r.id}`);
}

export async function updateIntake(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor(...DESK_ROLES);
  const res = await guard(async () => {
    await authorizeTicket(actor, ticketId, "editIntake");
    const parsed = readIntake(form);
    if (!parsed.success) return fail("Please fix the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
    const d = parsed.data;
    const current = await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId), columns: { branchId: true } });
    d.branchId = current!.branchId; // branch (and job number) are fixed once issued

    await db.transaction(async (tx) => {
      const device = await findOrCreateDeviceModel(tx, actor, { id: d.deviceModelId, brand: d.brand, deviceType: d.deviceType, model: d.model });
      const customerId = await upsertCustomer(tx, d, actor);
      const creds =
        d.credentialsAction === "clear"
          ? { devicePasswordEnc: null, securityPatternEnc: null, deviceAccountEnc: null }
          : d.credentialsAction === "set"
            ? {
                ...(d.devicePassword !== null && { devicePasswordEnc: encryptSecret(d.devicePassword) }),
                ...(d.securityPattern !== null && { securityPatternEnc: encryptSecret(d.securityPattern) }),
                ...(d.deviceAccount !== null && { deviceAccountEnc: encryptSecret(d.deviceAccount) }),
              }
            : {};
      await tx
        .update(tickets)
        .set({
          customerId,
          serviceType: d.serviceType,
          deviceModelId: device.id,
          brand: device.brand,
          deviceType: device.deviceType,
          model: device.model,
          serialNumber: d.serialNumber,
          productConfiguration: d.productConfiguration,
          condition: d.condition,
          problemReported: d.problemReported,
          preRepairChecklist: parseChecklist(d.checklist),
          expectedDeliveryAt: deliveryAt(d.expectedDelivery, d.expectedDeliveryTime),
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
 * Workflow: proof-gated moves, QA desk, payment
 * ──────────────────────────────────────────────────────────────────────────── */

function readWorkLog(form: FormData) {
  const action = str(form, "logAction");
  const proof = str(form, "logProof");
  const itemId = str(form, "logItemId");
  const productCode = str(form, "logProductCode");
  return action || proof || itemId ? { action, proof, itemId, productCode } : null;
}

/** Move a job to a stage (or just log work / add a note). */
export async function setStage(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor();
  const res = await guard(async () => {
    const to = str(form, "stage") as TicketStage;
    return fromResult(
      await moveStageCore(actor, ticketId, {
        to: to || null,
        note: str(form, "note"),
        showCustomer: form.get("showCustomer") === "on",
        workLog: readWorkLog(form),
      }),
    );
  });
  refresh();
  return res as ActionState;
}

export async function decideQa(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor(...DESK_ROLES);
  const res = await guard(async () =>
    fromResult(
      await qaDecisionCore(actor, ticketId, {
        result: form.get("result") === "approved" ? "approved" : "rejected",
        checklist: str(form, "checklist") || "[]",
        reason: str(form, "reason"),
      }),
    ),
  );
  refresh();
  return res as ActionState;
}

export async function collectPayment(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor(...DESK_ROLES);
  const notes: Record<string, number> = {};
  for (const [k, v] of form.entries()) if (k.startsWith("note_")) notes[k.slice(5)] = Number(v) || 0;
  const res = await guard(async () =>
    fromResult(
      await collectPaymentCore(actor, ticketId, {
        mode: form.get("mode") === "cash" ? "cash" : form.get("mode") === "upi" ? "upi" : (null as unknown as "upi"),
        reference: str(form, "reference"),
        notes,
        coins: Number(str(form, "coins") || 0),
      }),
    ),
  );
  refresh();
  return res as ActionState;
}

export async function assignTechnician(ticketId: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor(...DESK_ROLES);
  const res = await guard(async () => {
    const { ticket } = await authorizeTicket(actor, ticketId, "assign");
    const techId = String(form.get("technicianId") ?? "") || null;
    if (techId === ticket.assignedTechnicianId) return done("No change.");
    const tech = techId ? await techWorksAt(techId, ticket.branchId) : null;
    if (techId && !tech) return fail("That technician isn’t assigned to this job’s branch.");
    await db.transaction(async (tx) => {
      await tx.update(tickets).set({ assignedTechnicianId: techId }).where(eq(tickets.id, ticketId));
      await tx.insert(ticketEvents).values({
        ticketId,
        type: "assignment",
        body: tech ? `Assigned to ${tech.name}` : "Unassigned",
        authorId: actor.id,
      });
      if (tech) await notify(tx, [tech.id], { ticketId, kind: "assigned", title: `Assigned: ${ticket.jobSheetNo}`, body: `${actor.name} assigned this job to you.` });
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
  const actor = await getActor(...DESK_ROLES);
  const res = await guard(async () => {
    await authorizeTicket(actor, ticketId, "billing");
    const before = (await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId) }))!;
    const months = Number(form.get("warrantyMonths") ?? 0);
    if (!WARRANTY_OPTIONS.includes(months as (typeof WARRANTY_OPTIONS)[number])) return fail("Invalid warranty.");
    const estimatedCost = rupeesToPaise(form.get("estimatedCost"));
    const finalAmount = rupeesToPaise(form.get("finalAmount"));
    // Once payments are recorded through the counter, the paid total is owned by them.
    const hasPayments = !!(await db.query.payments.findFirst({ where: eq(payments.ticketId, ticketId), columns: { id: true } }));
    const advancePaid = form.has("advancePaid") && !hasPayments ? (rupeesToPaise(form.get("advancePaid")) ?? 0) : before.advancePaid;
    const warrantyNotes = String(form.get("warrantyNotes") ?? "").trim() || null;
    const date = str(form, "expectedDelivery");
    const time = str(form, "expectedDeliveryTime") || "18:00";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return fail("Pick the expected delivery date and time.", { expectedDelivery: ["Required."] });
    const expectedDeliveryAt = deliveryAt(date, time);

    const partWarranty: Record<string, number> = {};
    for (const [k, v] of form.entries()) if (k.startsWith("partWarranty.")) partWarranty[k.slice(13)] = Number(v);

    const changes: string[] = [];
    if (before.estimatedCost !== estimatedCost) changes.push(`Estimate ${formatINR(before.estimatedCost)} → ${formatINR(estimatedCost)}`);
    if (before.finalAmount !== finalAmount) changes.push(`Final amount ${formatINR(finalAmount)}`);
    if (before.advancePaid !== advancePaid) changes.push(`Paid ${formatINR(advancePaid)}`);
    if ((before.warrantyMonths ?? 0) !== months) changes.push(months ? `Warranty ${months} months` : "No warranty");
    if (before.expectedDeliveryAt?.getTime() !== expectedDeliveryAt.getTime()) changes.push("Expected delivery changed");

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
          ...(before.deliveredAt && { warrantyExpiresAt: months ? new Date(new Date(before.deliveredAt).setMonth(before.deliveredAt.getMonth() + months)) : null }),
        })
        .where(eq(tickets.id, ticketId));
      if (changes.length) {
        await tx.insert(ticketEvents).values({ ticketId, type: "estimate_change", body: changes.join(" · "), authorId: actor.id });
      }
    });
    await setPartWarrantiesCore(actor, ticketId, partWarranty);
    return done("Saved.");
  });
  refresh();
  return res as ActionState;
}

export async function issueInvoice(ticketId: string): Promise<ActionState> {
  const actor = await getActor(...DESK_ROLES);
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
      .returning({ inventoryItemId: ticketParts.inventoryItemId, stockUnitId: ticketParts.stockUnitId, quantity: ticketParts.quantity, ticketId: ticketParts.ticketId });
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
 * Notifications
 * ──────────────────────────────────────────────────────────────────────────── */

export async function markRead(ids?: string[]): Promise<void> {
  const actor = await getActor();
  await markNotificationsRead(actor.id, ids);
  refresh();
}

/* ────────────────────────────────────────────────────────────────────────────
 * Sensitive: device password / pattern
 * ──────────────────────────────────────────────────────────────────────────── */

export async function revealCredentials(ticketId: string): Promise<{ password: string | null; pattern: string | null; account?: string | null; error?: string }> {
  const actor = await getActor();
  try {
    await authorizeTicket(actor, ticketId, "revealCredentials");
  } catch {
    return { password: null, pattern: null, error: "You don't have access to this device's passcode." };
  }
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.id, ticketId),
    columns: { devicePasswordEnc: true, securityPatternEnc: true, deviceAccountEnc: true, credentialsPurgedAt: true },
  });
  if (!t || t.credentialsPurgedAt) return { password: null, pattern: null, error: "Passcode was erased after delivery." };
  await db.insert(ticketEvents).values({ ticketId, type: "credential_viewed", body: "Viewed device password / pattern", authorId: actor.id });
  return { password: decryptSecret(t.devicePasswordEnc), pattern: decryptSecret(t.securityPatternEnc), account: decryptSecret(t.deviceAccountEnc) };
}
