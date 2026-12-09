import "server-only";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { branches, customers, payments, qaReviews, ticketEvents, ticketParts, ticketTags, ticketWorkLogs, tickets, userBranches, users } from "@/db/schema";
import { CLOSED_STAGES, OPEN_STAGES, normalizeMobile, parseJobSheetNo, type TicketStage } from "@/lib/job-sheet";

const tech = alias(users, "tech");

const listColumns = {
  id: tickets.id,
  jobSheetNo: tickets.jobSheetNo,
  stage: tickets.stage,
  brand: tickets.brand,
  deviceType: tickets.deviceType,
  model: tickets.model,
  problemReported: tickets.problemReported,
  receivedAt: tickets.receivedAt,
  expectedDeliveryAt: tickets.expectedDeliveryAt,
  estimatedCost: tickets.estimatedCost,
  finalAmount: tickets.finalAmount,
  advancePaid: tickets.advancePaid,
  doneAt: tickets.doneAt,
  deliveredAt: tickets.deliveredAt,
  closedAt: tickets.closedAt,
  updatedAt: tickets.updatedAt,
  lastCustomerViewAt: tickets.lastCustomerViewAt,
  customerViewCount: tickets.customerViewCount,
  assignedTechnicianId: tickets.assignedTechnicianId,
  customerId: customers.id,
  customerName: customers.name,
  customerMobile: customers.mobile,
  branchId: branches.id,
  branchName: branches.name,
  techName: tech.name,
};

function baseList() {
  return db
    .select(listColumns)
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .innerJoin(branches, eq(branches.id, tickets.branchId))
    .leftJoin(tech, eq(tech.id, tickets.assignedTechnicianId))
    .$dynamic();
}

export type TicketRow = Awaited<ReturnType<ReturnType<typeof baseList>["execute"]>>[number];

export type TicketView = "open" | "in_progress" | "done" | "closed" | "all";

/** Free-text search: job sheet number, mobile digits, customer name, device. */
function searchFilter(q: string): SQL | undefined {
  const s = q.trim();
  if (!s) return undefined;
  const js = parseJobSheetNo(s);
  if (js) return eq(tickets.jobSheetNo, js);
  const digits = normalizeMobile(s);
  const like = `%${s.replace(/[%_]/g, "\\$&")}%`;
  return or(
    ilike(tickets.jobSheetNo, like),
    ilike(customers.name, like),
    ilike(tickets.model, like),
    ilike(sql`${tickets.brand} || ' ' || ${tickets.deviceType} || ' ' || ${tickets.model}`, like),
    ilike(tickets.serialNumber, like),
    digits.length >= 4 ? ilike(customers.mobile, `%${digits}%`) : undefined,
  );
}

/** Branch scope → SQL. null = everything, [] = nothing. */
export function inBranches(col: typeof tickets.branchId, ids: string[] | null | undefined): SQL | undefined {
  if (ids == null) return undefined;
  return ids.length ? inArray(col, ids) : sql`false`;
}

export async function listTickets(opts: {
  q?: string;
  branchId?: string | null;
  /** Actor's branch scope (null = all). Applied on top of branchId. */
  branchIds?: string[] | null;
  view?: TicketView;
  /** A user id, or "none" for unassigned jobs. */
  technicianId?: string;
  brand?: string;
  /** Received between these IST dates (yyyy-mm-dd, inclusive). */
  from?: string;
  to?: string;
  /** Only jobs where the customer still owes money. */
  balanceDue?: boolean;
  limit?: number;
}) {
  const where: (SQL | undefined)[] = [searchFilter(opts.q ?? ""), inBranches(tickets.branchId, opts.branchIds)];
  if (opts.branchId) where.push(eq(tickets.branchId, opts.branchId));
  if (opts.technicianId === "none") where.push(isNull(tickets.assignedTechnicianId));
  else if (opts.technicianId) where.push(eq(tickets.assignedTechnicianId, opts.technicianId));
  if (opts.brand) where.push(sql`lower(${tickets.brand}) = ${opts.brand.toLowerCase()}`);
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (opts.from && ymd.test(opts.from)) where.push(gte(tickets.receivedAt, new Date(`${opts.from}T00:00:00+05:30`)));
  if (opts.to && ymd.test(opts.to)) where.push(sql`${tickets.receivedAt} < (${opts.to}::date + 1)::timestamp at time zone 'Asia/Kolkata'`);
  if (opts.balanceDue)
    where.push(sql`coalesce(${tickets.finalAmount}, ${tickets.estimatedCost}, 0) > ${tickets.advancePaid}`, inArray(tickets.stage, OPEN_STAGES));
  switch (opts.view ?? "open") {
    case "open":
      where.push(inArray(tickets.stage, OPEN_STAGES));
      break;
    case "in_progress":
      where.push(inArray(tickets.stage, OPEN_STAGES.filter((s) => s !== "done")));
      break;
    case "done":
      where.push(eq(tickets.stage, "done"));
      break;
    case "closed":
      where.push(inArray(tickets.stage, CLOSED_STAGES));
      break;
  }
  return baseList()
    .where(and(...where))
    .orderBy(desc(tickets.receivedAt))
    .limit(opts.limit ?? 100);
}

/** Front Desk dashboard. */
export async function getDeskDashboard(branchIds: string[] | null) {
  const scope = inBranches(tickets.branchId, branchIds);
  const since72h = new Date(Date.now() - 72 * 3_600_000);
  const since3d = new Date(Date.now() - 3 * 86_400_000);
  const startOfDay = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) + "T00:00:00+05:30");

  const [readyForPickup, recentlyDelivered, recentlyChecked, stageCounts, [{ deliveredToday }], [{ receivedToday }], qaQueue] =
    await Promise.all([
      baseList().where(and(scope, eq(tickets.stage, "done"))).orderBy(asc(tickets.doneAt)).limit(25),
      baseList()
        .where(and(scope, eq(tickets.stage, "delivered"), gte(tickets.deliveredAt, since3d)))
        .orderBy(desc(tickets.deliveredAt))
        .limit(8),
      baseList()
        .where(and(scope, isNotNull(tickets.lastCustomerViewAt), gte(tickets.lastCustomerViewAt, since72h)))
        .orderBy(desc(tickets.lastCustomerViewAt))
        .limit(12),
      db
        .select({ stage: tickets.stage, n: count() })
        .from(tickets)
        .where(and(scope, inArray(tickets.stage, OPEN_STAGES)))
        .groupBy(tickets.stage),
      db.select({ deliveredToday: count() }).from(tickets).where(and(scope, gte(tickets.deliveredAt, startOfDay))),
      db.select({ receivedToday: count() }).from(tickets).where(and(scope, gte(tickets.receivedAt, startOfDay))),
      baseList().where(and(scope, eq(tickets.stage, "quality_check"))).orderBy(asc(tickets.updatedAt)).limit(25),
    ]);

  const byStage = Object.fromEntries(stageCounts.map((r) => [r.stage, r.n])) as Partial<Record<TicketStage, number>>;
  const open = stageCounts.reduce((a, r) => a + r.n, 0);
  return {
    readyForPickup,
    recentlyDelivered,
    recentlyChecked,
    qaQueue,
    counts: {
      open,
      inProgress: open - (byStage.done ?? 0),
      ready: byStage.done ?? 0,
      qa: byStage.quality_check ?? 0,
      awaitingApproval: byStage.awaiting_approval ?? 0,
      deliveredToday,
      receivedToday,
    },
  };
}

/** Technician home: my open jobs + unassigned jobs in my branch. */
export async function getTechQueue(techId: string, branchIds: string[] | null) {
  const [mine, unassigned] = await Promise.all([
    baseList()
      .where(and(eq(tickets.assignedTechnicianId, techId), inArray(tickets.stage, OPEN_STAGES)))
      .orderBy(asc(tickets.expectedDeliveryAt), asc(tickets.receivedAt)),
    baseList()
      .where(
        and(
          isNull(tickets.assignedTechnicianId),
          inArray(tickets.stage, OPEN_STAGES.filter((s) => s !== "done" && s !== "quality_check")),
          inBranches(tickets.branchId, branchIds),
        ),
      )
      .orderBy(asc(tickets.receivedAt))
      .limit(30),
  ]);
  return { mine, unassigned };
}

export async function getTaggedInbox(userId: string) {
  const by = alias(users, "by");
  return db
    .select({
      tagId: ticketTags.id,
      kind: ticketTags.kind,
      acknowledgedAt: ticketTags.acknowledgedAt,
      createdAt: ticketTags.createdAt,
      byName: by.name,
      note: ticketEvents.body,
      ticketId: tickets.id,
      jobSheetNo: tickets.jobSheetNo,
      stage: tickets.stage,
      brand: tickets.brand,
      deviceType: tickets.deviceType,
      model: tickets.model,
      branchName: branches.name,
    })
    .from(ticketTags)
    .innerJoin(tickets, eq(tickets.id, ticketTags.ticketId))
    .innerJoin(branches, eq(branches.id, tickets.branchId))
    .leftJoin(by, eq(by.id, ticketTags.taggedById))
    .leftJoin(ticketEvents, eq(ticketEvents.id, ticketTags.eventId))
    .where(eq(ticketTags.taggedUserId, userId))
    .orderBy(sql`${ticketTags.acknowledgedAt} is not null`, desc(ticketTags.createdAt))
    .limit(60);
}

export async function getTicketDetail(id: string) {
  return db.query.tickets.findFirst({
    where: eq(tickets.id, id),
    with: {
      customer: true,
      branch: true,
      assignedTechnician: { columns: { id: true, name: true } },
      createdBy: { columns: { id: true, name: true, role: true } },
      qaCompletedBy: { columns: { id: true, name: true } },
      parts: {
        orderBy: asc(ticketParts.createdAt),
        with: { stockUnit: { columns: { productCode: true, batchNo: true, supplier: true, purchaseDate: true, warrantyMonths: true } } },
      },
      events: { orderBy: desc(ticketEvents.createdAt), with: { author: { columns: { id: true, name: true, role: true } } } },
      workLogs: { orderBy: desc(ticketWorkLogs.createdAt), with: { author: { columns: { id: true, name: true } } } },
      qaReviews: { orderBy: desc(qaReviews.createdAt), with: { reviewer: { columns: { id: true, name: true } } } },
      payments: { orderBy: desc(payments.createdAt), with: { receivedBy: { columns: { id: true, name: true } } } },
      tags: {
        orderBy: desc(ticketTags.createdAt),
        with: {
          taggedUser: { columns: { id: true, name: true } },
          taggedBy: { columns: { id: true, name: true } },
        },
      },
    },
  });
}

export type TicketDetail = NonNullable<Awaited<ReturnType<typeof getTicketDetail>>>;

/**
 * Active technicians, for assignment and tagging pickers. branchIds lists every branch
 * they work at; pass a scope to get only technicians who work in one of those branches.
 */
export async function listTechnicians(scope: string[] | null = null) {
  const [rows, links] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, branchId: users.branchId, branchName: branches.name })
      .from(users)
      .leftJoin(branches, eq(branches.id, users.branchId))
      .where(and(eq(users.role, "technician"), or(isNull(users.banned), eq(users.banned, false))))
      .orderBy(asc(branches.name), asc(users.name)),
    db.select({ userId: userBranches.userId, branchId: userBranches.branchId }).from(userBranches),
  ]);
  return rows
    .map((r) => ({ ...r, branchIds: [...new Set([...(r.branchId ? [r.branchId] : []), ...links.filter((l) => l.userId === r.id).map((l) => l.branchId)])] }))
    .filter((r) => scope === null || r.branchIds.some((b) => scope.includes(b)));
}

export type TechOption = Awaited<ReturnType<typeof listTechnicians>>[number];

/** Recent device-passcode reveals — shown under the passcode card for accountability. */
export async function recentReveals(ticketId: string) {
  return db
    .select({ at: ticketEvents.createdAt, by: users.name })
    .from(ticketEvents)
    .leftJoin(users, eq(users.id, ticketEvents.authorId))
    .where(and(eq(ticketEvents.ticketId, ticketId), eq(ticketEvents.type, "credential_viewed")))
    .orderBy(desc(ticketEvents.createdAt))
    .limit(3);
}
