import "server-only";
/**
 * Ticket business logic shared by the web (server actions) and the mobile API.
 * NOT a "use server" module on purpose: these functions take an `actor` argument,
 * and anything exported from a "use server" file is callable from the browser.
 * Callers must resolve the actor from the session themselves.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { branches, customers, jobIdCounters, ticketEvents, tickets, users } from "@/db/schema";
import { PRE_REPAIR_CHECKS, formatJobId, formatJobSheetNo, jobIdPeriod, normalizeMobile, type ChecklistEntry } from "@/lib/job-sheet";
import { encryptSecret, generateStatusKey } from "@/lib/secrets";
import { rupeesToPaise } from "@/lib/utils";
import { inScope, isDesk, type Actor } from "../access";
import { inlineIssues } from "@/lib/issues";
import { findOrCreateDeviceModel } from "./devices";
import { notify, techBranchIds } from "./notifications";

export type Fail = { ok: false; message: string; errors?: Record<string, string[] | undefined> };
const fail = (message: string, errors?: Fail["errors"]): Fail => ({ ok: false, message, errors });

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const optText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable();

export const intakeSchema = z.object({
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
  deviceModelId: optText.refine((v) => !v || /^[0-9a-f-]{36}$/i.test(v), "Pick a device from the list."),
  brand: z.string().trim().min(1, "Required."),
  deviceType: z.string().trim().min(1, "Required."),
  model: z.string().trim().min(1, "Required."),
  serialNumber: optText.transform((v) => (v && /^nil+$/i.test(v) ? null : v)),
  productConfiguration: optText,
  condition: optText,
  devicePassword: optText,
  deviceAccount: optText.refine((v) => !v || v.length <= 120, "Too long."),
  securityPattern: optText.refine((v) => !v || /^[1-9](-[1-9]){3,8}$/.test(v), "Draw at least 4 dots."),
  credentialsAction: z.enum(["keep", "set", "clear"]).default("set"),
  problemReported: z.string().trim().min(2, "Describe the problem reported by the customer."),
  checklist: z.string(),
  estimatedCost: z.string(),
  advancePaid: z.string(),
  /** yyyy-mm-dd (calendar picker) — mandatory. */
  expectedDelivery: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the expected delivery date."),
  /** HH:MM, 24 h (time picker) — mandatory. */
  expectedDeliveryTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick the expected delivery time."),
  assignedTechnicianId: optText,
  termsAcknowledged: z.string().optional(),
  intent: z.enum(["print", "save", "label"]).default("print"),
});
export type IntakeData = z.infer<typeof intakeSchema>;

/** Date + time inputs (IST) → instant. */
export function deliveryAt(date: string, time: string) {
  return new Date(`${date}T${time}:00+05:30`);
}

export function parseChecklist(json: string): ChecklistEntry[] {
  return parseChecks(json, PRE_REPAIR_CHECKS);
}

export function parseChecks(json: string, master: readonly { key: string; label: string }[]): ChecklistEntry[] {
  let input: unknown;
  try {
    input = JSON.parse(json);
  } catch {
    input = [];
  }
  const map = new Map<string, string>(
    Array.isArray(input) ? input.filter((e) => e && typeof e.key === "string").map((e) => [e.key, e.result]) : [],
  );
  return master.map((c) => {
    const r = map.get(c.key);
    return { key: c.key, label: c.label, result: r === "working" || r === "not_working" ? r : "not_tested" };
  });
}

/** Reads intake fields from FormData (web) — the API builds a FormData from JSON with the same keys. */
export function readIntake(form: FormData) {
  const raw = Object.fromEntries(
    [...intakeSchema.keyof().options].map((k) => {
      const v = form.get(k);
      if (v !== null) return [k, String(v)];
      return [k, ["termsAcknowledged", "credentialsAction", "intent"].includes(k) ? undefined : ""];
    }),
  );
  // The web job sheet only takes devices from the catalogue (Settings → Device models).
  if (form.has("deviceFromCatalogue") && !raw.deviceModelId)
    return intakeSchema
      .superRefine((_, ctx) => ctx.addIssue({ code: "custom", path: ["deviceModelId"], message: "Pick the device model from the list, or add it there." }))
      .safeParse(raw);
  return intakeSchema.safeParse(raw);
}

export async function upsertCustomer(tx: Tx, d: Pick<IntakeData, "mobile" | "customerName" | "altMobile" | "branchId">, actor: Actor) {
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

/**
 * Issue the next job number for a branch, atomically.
 *  - Branch with a location code: [LOCATION_ID]-[MM]-[YYYY]-[SEQUENCE] (counter per reset period).
 *  - Otherwise the legacy printed-book format PREFIX/SEQ.
 */
export async function allocateJobNumber(tx: Tx, branchId: string, at = new Date()): Promise<{ no: string; seq: number }> {
  const b = await tx.query.branches.findFirst({
    where: and(eq(branches.id, branchId), eq(branches.isActive, true)),
    columns: { locationCode: true, jobIdReset: true },
  });
  if (!b) throw new Error("That branch is not active.");

  if (b.locationCode) {
    const period = jobIdPeriod(b.jobIdReset, at);
    // A renamed location code could land on numbers already issued: skip past them.
    for (let i = 0; i < 50; i++) {
      const [c] = await tx
        .insert(jobIdCounters)
        .values({ branchId, period, lastSeq: 1 })
        .onConflictDoUpdate({ target: [jobIdCounters.branchId, jobIdCounters.period], set: { lastSeq: sql`${jobIdCounters.lastSeq} + 1` } })
        .returning({ seq: jobIdCounters.lastSeq });
      const no = formatJobId(b.locationCode, at, c.seq);
      const taken = await tx.query.tickets.findFirst({ where: eq(tickets.jobSheetNo, no), columns: { id: true } });
      if (!taken) return { no, seq: c.seq };
    }
    throw new Error("Couldn’t allocate a Job ID — check the branch’s location code.");
  }

  const [legacy] = await tx
    .update(branches)
    .set({ jobSheetNextSeq: sql`${branches.jobSheetNextSeq} + 1` })
    .where(eq(branches.id, branchId))
    .returning({ prefix: branches.jobSheetPrefix, seq: sql<number>`${branches.jobSheetNextSeq} - 1` });
  return { no: formatJobSheetNo(legacy.prefix, legacy.seq), seq: legacy.seq };
}

/** Is this technician assigned to the branch (primary or extra)? */
export async function techWorksAt(techId: string, branchId: string) {
  const tech = await db.query.users.findFirst({ where: and(eq(users.id, techId), eq(users.role, "technician")), columns: { id: true, name: true, branchId: true, banned: true } });
  if (!tech || tech.banned) return null;
  const ids = await techBranchIds(tech.id, tech.branchId);
  return ids.includes(branchId) ? tech : null;
}

/** Validate intake and issue the next job number atomically. */
export async function createTicketCore(
  actor: Actor,
  form: FormData,
): Promise<Fail | { ok: true; id: string; jobSheetNo: string; intent: "print" | "save" | "label" }> {
  if (!isDesk(actor)) return fail("Only Front Desk can create job sheets.");
  const parsed = readIntake(form);
  if (!parsed.success) return fail("Please fix the highlighted fields.", z.flattenError(parsed.error).fieldErrors);
  const d = parsed.data;
  if (!d.termsAcknowledged) return fail("The customer must acknowledge the terms & conditions.", { termsAcknowledged: ["Required."] });
  if (!inScope(actor, d.branchId)) return fail("You can only create job sheets for your own branch.");
  const expectedDeliveryAt = deliveryAt(d.expectedDelivery, d.expectedDeliveryTime);
  if (expectedDeliveryAt.getTime() < Date.now() - 5 * 60_000) {
    return fail("Expected delivery must be in the future.", { expectedDelivery: ["Must be in the future."] });
  }
  if (d.assignedTechnicianId && !(await techWorksAt(d.assignedTechnicianId, d.branchId))) {
    return fail("That technician doesn’t work at this branch.", { assignedTechnicianId: ["Not at this branch."] });
  }

  try {
    const t = await db.transaction(async (tx) => {
      const now = new Date();
      const job = await allocateJobNumber(tx, d.branchId, now);
      const device = await findOrCreateDeviceModel(tx, actor, { id: d.deviceModelId, brand: d.brand, deviceType: d.deviceType, model: d.model });
      const customerId = await upsertCustomer(tx, d, actor);
      const [row] = await tx
        .insert(tickets)
        .values({
          jobSheetNo: job.no,
          jobSheetSeq: job.seq,
          branchId: d.branchId,
          statusKey: generateStatusKey(),
          receivedAt: now,
          serviceType: d.serviceType,
          customerId,
          deviceModelId: device.id,
          brand: device.brand,
          deviceType: device.deviceType,
          model: device.model,
          serialNumber: d.serialNumber,
          productConfiguration: d.productConfiguration,
          condition: d.condition,
          devicePasswordEnc: encryptSecret(d.devicePassword),
          securityPatternEnc: encryptSecret(d.securityPattern),
          deviceAccountEnc: encryptSecret(d.deviceAccount),
          problemReported: d.problemReported,
          preRepairChecklist: parseChecklist(d.checklist),
          termsAcknowledgedAt: now,
          expectedDeliveryAt,
          estimatedCost: rupeesToPaise(d.estimatedCost),
          advancePaid: rupeesToPaise(d.advancePaid) ?? 0,
          assignedTechnicianId: d.assignedTechnicianId,
          createdById: actor.id,
        })
        .returning({ id: tickets.id, jobSheetNo: tickets.jobSheetNo });

      await tx.insert(ticketEvents).values({
        ticketId: row.id,
        type: "created",
        toStage: "received",
        body: `Job ${row.jobSheetNo} created`,
        authorId: actor.id,
      });
      if (d.assignedTechnicianId) {
        const tech = await tx.query.users.findFirst({ where: eq(users.id, d.assignedTechnicianId), columns: { name: true } });
        await tx
          .insert(ticketEvents)
          .values({ ticketId: row.id, type: "assignment", body: `Assigned to ${tech?.name ?? "technician"}`, authorId: actor.id });
        await notify(tx, [d.assignedTechnicianId], { ticketId: row.id, kind: "assigned", title: `New job ${row.jobSheetNo}`, body: `${device.brand} ${device.model} — ${inlineIssues(d.problemReported)}` });
      }
      return row;
    });
    return { ok: true, id: t.id, jobSheetNo: t.jobSheetNo, intent: d.intent };
  } catch (e) {
    console.error(e);
    return fail(e instanceof Error ? e.message : "Something went wrong.");
  }
}

/** Technician picks up an unassigned job in their branch. Returns false if it was already taken. */
export async function claimTicketCore(actor: Actor, ticketId: string): Promise<boolean> {
  if (actor.role !== "technician") return false;
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.id, ticketId),
    columns: { branchId: true, assignedTechnicianId: true, closedAt: true },
  });
  if (!t || t.assignedTechnicianId || t.closedAt || !inScope(actor, t.branchId)) return false;
  return db.transaction(async (tx) => {
    const r = await tx
      .update(tickets)
      .set({ assignedTechnicianId: actor.id })
      .where(and(eq(tickets.id, ticketId), isNull(tickets.assignedTechnicianId)))
      .returning({ id: tickets.id });
    if (r.length) {
      await tx.insert(ticketEvents).values({ ticketId, type: "assignment", body: `${actor.name} picked up this job`, authorId: actor.id });
    }
    return r.length > 0;
  });
}
