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
  PRE_REPAIR_CHECKS,
  STAGE_LABEL,
  WARRANTY_OPTIONS,
  formatJobSheetNo,
  normalizeMobile,
  type ChecklistEntry,
  type TicketStage,
} from "@/lib/job-sheet";
import { decryptSecret, encryptSecret, generateStatusKey } from "@/lib/secrets";
import { formatINR, fromDateInput, rupeesToPaise } from "@/lib/utils";
import { authorizeTicket, getActor, type Actor } from "../access";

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

const optText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable();

const intakeSchema = z.object({
  branchId: z.string().uuid({ message: "Choose a branch." }),
  serviceType: z.enum(["carry_in", "pickup", "courier", "onsite"]),
  mobile: z
    .string()
    .transform(normalizeMobile)
    .refine((v) => /^[6-9]\d{9}$/.test(v), "Enter a valid 10-digit mobile number."),
  altMobile: z
    .string()
    .transform(normalizeMobile)
    .refine((v) => v === "" || /^\d{10}$/.test(v), "Enter a valid 10-digit number.")
    .transform((v) => v || null),
  customerName: z.string().trim().min(2, "Enter the customer's name."),
  brand: z.string().trim().min(1, "Required."),
  deviceType: z.string().trim().min(1, "Required."),
  model: z.string().trim().min(1, "Required."),
  serialNumber: optText.transform((v) => (v && /^nil+$/i.test(v) ? null : v)),
  productConfiguration: optText,
  condition: optText,
  devicePassword: optText,
  securityPattern: optText.refine((v) => !v || /^[1-9](-[1-9]){3,8}$/.test(v), "Draw at least 4 dots."),
  credentialsAction: z.enum(["keep", "set", "clear"]).default("set"),
  problemReported: z.string().trim().min(2, "Describe the problem reported by the customer."),
  checklist: z.string(),
  estimatedCost: z.string(),
  advancePaid: z.string(),
  expectedDelivery: z.string(),
  assignedTechnicianId: optText,
  termsAcknowledged: z.string().optional(),
  intent: z.enum(["print", "save"]).default("print"),
});

function parseChecklist(json: string): ChecklistEntry[] {
  let input: unknown;
  try {
    input = JSON.parse(json);
  } catch {
    input = [];
  }
  const map = new Map<string, string>(
    Array.isArray(input) ? input.filter((e) => e && typeof e.key === "string").map((e) => [e.key, e.result]) : [],
  );
  return PRE_REPAIR_CHECKS.map((c) => {
    const r = map.get(c.key);
    return { key: c.key, label: c.label, result: r === "working" || r === "not_working" ? r : "not_tested" };
  });
}

function readIntake(form: FormData) {
  const raw = Object.fromEntries(
    [...intakeSchema.keyof().options].map((k) => {
      const v = form.get(k);
      if (v !== null) return [k, String(v)];
      return [k, ["termsAcknowledged", "credentialsAction", "intent"].includes(k) ? undefined : ""];
    }),
  );
  return intakeSchema.safeParse(raw);
}

async function upsertCustomer(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], d: z.infer<typeof intakeSchema>, actor: Actor) {
  const existing = await tx.query.customers.findFirst({
    where: and(eq(customers.mobile, d.mobile), isNull(customers.deletedAt)),
  });
  if (existing) {
    if (existing.name !== d.customerName || (d.altMobile && existing.altMobile !== d.altMobile)) {
      await tx
        .update(customers)
        .set({ name: d.customerName, altMobile: d.altMobile ?? existing.altMobile })
        .where(eq(customers.id, existing.id));
    }
    return existing.id;
  }
  const [c] = await tx
    .insert(customers)
    .values({ name: d.customerName, mobile: d.mobile, altMobile: d.altMobile, firstBranchId: d.branchId, createdById: actor.id })
    .returning({ id: customers.id });
  return c.id;
}

export async function createTicket(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await getActor("front_desk", "admin");
  const parsed = readIntake(form);
  if (!parsed.success) return fail("Please fix the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
  const d = parsed.data;
  if (!d.termsAcknowledged) return fail("The customer must acknowledge the terms & conditions.", { termsAcknowledged: ["Required."] });
  if (actor.role === "front_desk" && actor.branchId && d.branchId !== actor.branchId) {
    return fail("You can only create job sheets for your own branch.");
  }

  const result = await guard(() =>
    db.transaction(async (tx) => {
      // Atomically take the next job sheet number for this branch.
      const [b] = await tx
        .update(branches)
        .set({ jobSheetNextSeq: sql`${branches.jobSheetNextSeq} + 1` })
        .where(and(eq(branches.id, d.branchId), eq(branches.isActive, true)))
        .returning({ prefix: branches.jobSheetPrefix, seq: sql<number>`${branches.jobSheetNextSeq} - 1` });
      if (!b) throw new Error("That branch is not active.");

      const customerId = await upsertCustomer(tx, d, actor);
      const [t] = await tx
        .insert(tickets)
        .values({
          jobSheetNo: formatJobSheetNo(b.prefix, b.seq),
          jobSheetSeq: b.seq,
          branchId: d.branchId,
          statusKey: generateStatusKey(),
          serviceType: d.serviceType,
          customerId,
          brand: d.brand,
          deviceType: d.deviceType,
          model: d.model,
          serialNumber: d.serialNumber,
          productConfiguration: d.productConfiguration,
          condition: d.condition,
          devicePasswordEnc: encryptSecret(d.devicePassword),
          securityPatternEnc: encryptSecret(d.securityPattern),
          problemReported: d.problemReported,
          preRepairChecklist: parseChecklist(d.checklist),
          termsAcknowledgedAt: new Date(),
          expectedDeliveryAt: fromDateInput(d.expectedDelivery),
          estimatedCost: rupeesToPaise(d.estimatedCost),
          advancePaid: rupeesToPaise(d.advancePaid) ?? 0,
          assignedTechnicianId: d.assignedTechnicianId,
          createdById: actor.id,
        })
        .returning({ id: tickets.id, jobSheetNo: tickets.jobSheetNo });

      await tx.insert(ticketEvents).values({
        ticketId: t.id,
        type: "created",
        toStage: "received",
        body: `Job sheet ${t.jobSheetNo} created`,
        authorId: actor.id,
      });
      if (d.assignedTechnicianId) {
        const tech = await tx.query.users.findFirst({ where: eq(users.id, d.assignedTechnicianId), columns: { name: true } });
        await tx.insert(ticketEvents).values({ ticketId: t.id, type: "assignment", body: `Assigned to ${tech?.name ?? "technician"}`, authorId: actor.id });
      }
      return t;
    }),
  );
  if (!result || "ok" in result) return result as ActionState;

  refresh();
  redirect(d.intent === "print" ? `/print/${result.id}?auto=1` : `/desk/tickets/${result.id}`);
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
  const t = await db.query.tickets.findFirst({ where: eq(tickets.id, ticketId), columns: { branchId: true, assignedTechnicianId: true, closedAt: true } });
  if (!t || t.assignedTechnicianId || t.closedAt || (actor.branchId && t.branchId !== actor.branchId)) return;
  await db.transaction(async (tx) => {
    const r = await tx
      .update(tickets)
      .set({ assignedTechnicianId: actor.id })
      .where(and(eq(tickets.id, ticketId), isNull(tickets.assignedTechnicianId)))
      .returning({ id: tickets.id });
    if (r.length) await tx.insert(ticketEvents).values({ ticketId, type: "assignment", body: `${actor.name} picked up this job`, authorId: actor.id });
  });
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
  await db.delete(ticketParts).where(and(eq(ticketParts.id, partId), eq(ticketParts.ticketId, ticketId)));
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
