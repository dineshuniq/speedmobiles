import "server-only";
/**
 * Manager supervision: workload of every Front Desk and Technician in the manager's
 * branch(es), escalations, the QA desk and a combined action log.
 * Admin sees the same views across all branches (scope = null).
 */
import { and, asc, desc, eq, exists, gte, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { branches, customers, inventoryAuditLogs, inventoryItems, qaReviews, ticketEvents, tickets, userBranches, users } from "@/db/schema";
import { OPEN_STAGES } from "@/lib/job-sheet";
import { inBranches } from "./tickets";

const istDayStart = () => new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) + "T00:00:00+05:30");

/** Staff (non-admin) who work in any of these branches. */
function staffInScope(scope: string[] | null): SQL | undefined {
  if (scope === null) return undefined;
  if (!scope.length) return sql`false`;
  return or(
    inArray(users.branchId, scope),
    exists(db.select({ x: sql`1` }).from(userBranches).where(and(eq(userBranches.userId, users.id), inArray(userBranches.branchId, scope)))),
  );
}

export async function getTeamOverview(scope: string[] | null) {
  const now = new Date();
  const day = istDayStart();
  const week = new Date(Date.now() - 7 * 86_400_000);
  const open = inArray(tickets.stage, OPEN_STAGES);
  const t = inBranches(tickets.branchId, scope);

  const [techs, desk] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        banned: users.banned,
        branchName: branches.name,
        open: sql<number>`count(${tickets.id}) filter (where ${open} and ${tickets.stage} not in ('done','quality_check'))::int`,
        inQa: sql<number>`count(${tickets.id}) filter (where ${tickets.stage} = 'quality_check')::int`,
        overdue: sql<number>`count(${tickets.id}) filter (where ${open} and ${tickets.stage} not in ('done','quality_check') and ${tickets.expectedDeliveryAt} < ${now.toISOString()}::timestamptz)::int`,
        doneWeek: sql<number>`count(${tickets.id}) filter (where ${tickets.doneAt} >= ${week.toISOString()}::timestamptz)::int`,
        returnedFromQa: sql<number>`(select count(*)::int from ${qaReviews} q join ${tickets} t2 on t2.id = q.ticket_id where t2.assigned_technician_id = ${users.id} and q.result = 'rejected' and q.created_at >= ${week.toISOString()}::timestamptz)`,
      })
      .from(users)
      .leftJoin(branches, eq(branches.id, users.branchId))
      .leftJoin(tickets, and(eq(tickets.assignedTechnicianId, users.id), t))
      .where(and(eq(users.role, "technician"), staffInScope(scope)))
      .groupBy(users.id, branches.name)
      .orderBy(asc(users.name)),
    db
      .select({
        id: users.id,
        name: users.name,
        role: users.role,
        banned: users.banned,
        branchName: branches.name,
        createdToday: sql<number>`count(${tickets.id}) filter (where ${tickets.receivedAt} >= ${day.toISOString()}::timestamptz)::int`,
        createdWeek: sql<number>`count(${tickets.id}) filter (where ${tickets.receivedAt} >= ${week.toISOString()}::timestamptz)::int`,
        qaPending: sql<number>`count(${tickets.id}) filter (where ${tickets.stage} = 'quality_check')::int`,
        readyForPickup: sql<number>`count(${tickets.id}) filter (where ${tickets.stage} = 'done')::int`,
      })
      .from(users)
      .leftJoin(branches, eq(branches.id, users.branchId))
      .leftJoin(tickets, and(eq(tickets.createdById, users.id), t))
      .where(and(inArray(users.role, ["front_desk", "manager"]), staffInScope(scope)))
      .groupBy(users.id, branches.name)
      .orderBy(asc(users.role), asc(users.name)),
  ]);
  return { techs, desk };
}

export type TeamOverview = Awaited<ReturnType<typeof getTeamOverview>>;

const tech = alias(users, "tech");

/** Jobs that need a manager's attention. */
export async function getEscalations(scope: string[] | null) {
  const now = new Date();
  const t = inBranches(tickets.branchId, scope);
  const cols = {
    id: tickets.id,
    jobSheetNo: tickets.jobSheetNo,
    stage: tickets.stage,
    brand: tickets.brand,
    model: tickets.model,
    receivedAt: tickets.receivedAt,
    expectedDeliveryAt: tickets.expectedDeliveryAt,
    updatedAt: tickets.updatedAt,
    branchName: branches.name,
    customerName: customers.name,
    techName: tech.name,
    qaReturns: sql<number>`(select count(*)::int from ${qaReviews} q where q.ticket_id = ${tickets.id} and q.result = 'rejected')`,
  };
  const base = () =>
    db
      .select(cols)
      .from(tickets)
      .innerJoin(branches, eq(branches.id, tickets.branchId))
      .innerJoin(customers, eq(customers.id, tickets.customerId))
      .leftJoin(tech, eq(tech.id, tickets.assignedTechnicianId));
  const working = inArray(tickets.stage, ["received", "diagnosing", "awaiting_approval", "awaiting_parts", "in_repair", "quality_check"]);
  const [overdue, unassigned, qaReturned, stuck] = await Promise.all([
    base().where(and(t, working, lt(tickets.expectedDeliveryAt, now))).orderBy(asc(tickets.expectedDeliveryAt)).limit(30),
    base().where(and(t, working, isNull(tickets.assignedTechnicianId), lt(tickets.receivedAt, new Date(Date.now() - 24 * 3_600_000)))).orderBy(asc(tickets.receivedAt)).limit(30),
    base()
      .where(and(t, working, sql`exists (select 1 from ${qaReviews} q where q.ticket_id = ${tickets.id} and q.result = 'rejected')`))
      .orderBy(desc(tickets.updatedAt))
      .limit(30),
    base()
      .where(and(t, inArray(tickets.stage, ["awaiting_approval", "awaiting_parts"]), lt(tickets.updatedAt, new Date(Date.now() - 48 * 3_600_000))))
      .orderBy(asc(tickets.updatedAt))
      .limit(30),
  ]);
  return { overdue, unassigned, qaReturned, stuck };
}

/** QA desk: jobs waiting for quality check, oldest first, with who created and who repaired. */
export async function getQaQueue(scope: string[] | null) {
  const creator = alias(users, "creator");
  return db
    .select({
      id: tickets.id,
      jobSheetNo: tickets.jobSheetNo,
      brand: tickets.brand,
      deviceType: tickets.deviceType,
      model: tickets.model,
      problemReported: tickets.problemReported,
      expectedDeliveryAt: tickets.expectedDeliveryAt,
      branchName: branches.name,
      customerName: customers.name,
      createdById: tickets.createdById,
      creatorName: creator.name,
      techName: tech.name,
      sentAt: sql<Date>`(select max(e.created_at) from ${ticketEvents} e where e.ticket_id = ${tickets.id} and e.type = 'qa_requested')`.mapWith((v) => (v ? new Date(v as string) : null)),
      qaReturns: sql<number>`(select count(*)::int from ${qaReviews} q where q.ticket_id = ${tickets.id} and q.result = 'rejected')`,
    })
    .from(tickets)
    .innerJoin(branches, eq(branches.id, tickets.branchId))
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .leftJoin(tech, eq(tech.id, tickets.assignedTechnicianId))
    .leftJoin(creator, eq(creator.id, tickets.createdById))
    .where(and(eq(tickets.stage, "quality_check"), inBranches(tickets.branchId, scope)))
    .orderBy(asc(tickets.updatedAt))
    .limit(100);
}

export type QaRow = Awaited<ReturnType<typeof getQaQueue>>[number];

/** Combined action log: job activity + inventory audit, newest first. */
export async function getActionLog(scope: string[] | null, opts: { userId?: string | null; limit?: number; since?: Date } = {}) {
  const author = alias(users, "author");
  const limit = opts.limit ?? 120;
  const [jobs, stock] = await Promise.all([
    db
      .select({
        id: ticketEvents.id,
        at: ticketEvents.createdAt,
        type: ticketEvents.type,
        body: ticketEvents.body,
        authorId: ticketEvents.authorId,
        authorName: author.name,
        authorRole: author.role,
        ticketId: tickets.id,
        jobSheetNo: tickets.jobSheetNo,
        branchName: branches.name,
      })
      .from(ticketEvents)
      .innerJoin(tickets, eq(tickets.id, ticketEvents.ticketId))
      .innerJoin(branches, eq(branches.id, tickets.branchId))
      .leftJoin(author, eq(author.id, ticketEvents.authorId))
      .where(and(inBranches(tickets.branchId, scope), opts.userId ? eq(ticketEvents.authorId, opts.userId) : undefined, opts.since ? gte(ticketEvents.createdAt, opts.since) : undefined))
      .orderBy(desc(ticketEvents.createdAt))
      .limit(limit),
    db
      .select({
        id: inventoryAuditLogs.id,
        at: inventoryAuditLogs.createdAt,
        type: inventoryAuditLogs.action,
        body: inventoryAuditLogs.summary,
        authorId: inventoryAuditLogs.authorId,
        authorName: author.name,
        authorRole: author.role,
        itemId: inventoryItems.id,
        branchName: branches.name,
      })
      .from(inventoryAuditLogs)
      .leftJoin(inventoryItems, eq(inventoryItems.id, inventoryAuditLogs.itemId))
      .leftJoin(branches, eq(branches.id, inventoryAuditLogs.branchId))
      .leftJoin(author, eq(author.id, inventoryAuditLogs.authorId))
      .where(
        and(
          scope === null ? undefined : scope.length ? inArray(inventoryAuditLogs.branchId, scope) : sql`false`,
          opts.userId ? eq(inventoryAuditLogs.authorId, opts.userId) : undefined,
          opts.since ? gte(inventoryAuditLogs.createdAt, opts.since) : undefined,
        ),
      )
      .orderBy(desc(inventoryAuditLogs.createdAt))
      .limit(limit),
  ]);
  return [
    ...jobs.map((j) => ({ ...j, source: "job" as const, itemId: null as string | null })),
    ...stock.map((s) => ({ ...s, source: "stock" as const, ticketId: null as string | null, jobSheetNo: null as string | null })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, limit);
}

export type ActionLogRow = Awaited<ReturnType<typeof getActionLog>>[number];

/** A staff member's live queue (for the manager drill-down). */
export async function getStaffQueue(userId: string, scope: string[] | null) {
  const creatorOrTech = or(eq(tickets.assignedTechnicianId, userId), eq(tickets.createdById, userId));
  return db
    .select({
      id: tickets.id,
      jobSheetNo: tickets.jobSheetNo,
      stage: tickets.stage,
      brand: tickets.brand,
      model: tickets.model,
      expectedDeliveryAt: tickets.expectedDeliveryAt,
      receivedAt: tickets.receivedAt,
      customerName: customers.name,
      branchName: branches.name,
      techName: tech.name,
      assignedTechnicianId: tickets.assignedTechnicianId,
    })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .innerJoin(branches, eq(branches.id, tickets.branchId))
    .leftJoin(tech, eq(tech.id, tickets.assignedTechnicianId))
    .where(and(creatorOrTech, inArray(tickets.stage, OPEN_STAGES), inBranches(tickets.branchId, scope)))
    .orderBy(asc(tickets.expectedDeliveryAt))
    .limit(100);
}

/** Who the manager may supervise (for drill-down authorisation). */
export async function staffMember(userId: string, scope: string[] | null) {
  const [u] = await db
    .select({ id: users.id, name: users.name, role: users.role, email: users.email, banned: users.banned, branchName: branches.name })
    .from(users)
    .leftJoin(branches, eq(branches.id, users.branchId))
    .where(and(eq(users.id, userId), inArray(users.role, ["technician", "front_desk", "manager"]), staffInScope(scope)));
  return u ?? null;
}
