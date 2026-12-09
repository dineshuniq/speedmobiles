import "server-only";
import { and, desc, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications, tickets, userBranches, users } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = Tx | typeof db;

type Note = { ticketId: string | null; kind: (typeof notifications.$inferInsert)["kind"]; title: string; body?: string | null };

/** Queue an in-app notification for each user (deduped, skips empty ids). */
export async function notify(tx: Exec, userIds: (string | null | undefined)[], n: Note) {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))];
  if (!ids.length) return;
  await tx.insert(notifications).values(ids.map((userId) => ({ userId, ticketId: n.ticketId, kind: n.kind, title: n.title, body: n.body ?? null })));
}

/** Active managers scoped to a branch (primary or extra assignment). */
export async function branchManagers(tx: Exec, branchId: string) {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.role, "manager"),
        or(isNull(users.banned), eq(users.banned, false)),
        or(
          eq(users.branchId, branchId),
          exists(tx.select({ x: sql`1` }).from(userBranches).where(and(eq(userBranches.userId, users.id), eq(userBranches.branchId, branchId)))),
        ),
      ),
    );
  return rows.map((r) => r.id);
}

/** All branch ids a technician works at. */
export async function techBranchIds(userId: string, primary: string | null) {
  const rows = await db.select({ branchId: userBranches.branchId }).from(userBranches).where(eq(userBranches.userId, userId));
  return [...new Set([...(primary ? [primary] : []), ...rows.map((r) => r.branchId)])];
}

export async function unreadCount(userId: string) {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return n;
}

export async function listNotifications(userId: string, limit = 50) {
  return db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      title: notifications.title,
      body: notifications.body,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt,
      ticketId: notifications.ticketId,
      jobSheetNo: tickets.jobSheetNo,
    })
    .from(notifications)
    .leftJoin(tickets, eq(tickets.id, notifications.ticketId))
    .where(eq(notifications.userId, userId))
    .orderBy(sql`${notifications.readAt} is not null`, desc(notifications.createdAt))
    .limit(limit);
}

export async function markNotificationsRead(userId: string, ids?: string[]) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), ids?.length ? inArray(notifications.id, ids) : undefined));
}
