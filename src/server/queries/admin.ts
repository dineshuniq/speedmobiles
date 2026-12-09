import "server-only";
import { asc, count, eq, inArray, or, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { branches, tickets, userBranches, users } from "@/db/schema";
import { OPEN_STAGES } from "@/lib/job-sheet";

/** Admin overview ("Pulse"): health per branch + staff counts. Shared by web and mobile. */
export async function getAdminPulse() {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const monthStart = new Date(`${today.slice(0, 8)}01T00:00:00+05:30`).toISOString();
  const dayStart = new Date(`${today}T00:00:00+05:30`).toISOString();
  const now = new Date().toISOString();
  const open = inArray(tickets.stage, OPEN_STAGES);

  const [perBranch, staffCounts] = await Promise.all([
    db
      .select({
        id: branches.id,
        name: branches.name,
        isActive: branches.isActive,
        open: sql<number>`count(${tickets.id}) filter (where ${open})::int`,
        overdue: sql<number>`count(${tickets.id}) filter (where ${open} and ${tickets.stage} <> 'done' and ${tickets.expectedDeliveryAt} < ${now}::timestamptz)::int`,
        awaitingApproval: sql<number>`count(${tickets.id}) filter (where ${tickets.stage} = 'awaiting_approval')::int`,
        ready: sql<number>`count(${tickets.id}) filter (where ${tickets.stage} = 'done')::int`,
        unassigned: sql<number>`count(${tickets.id}) filter (where ${open} and ${tickets.assignedTechnicianId} is null)::int`,
        receivedToday: sql<number>`count(${tickets.id}) filter (where ${tickets.receivedAt} >= ${dayStart}::timestamptz)::int`,
        deliveredMonth: sql<number>`count(${tickets.id}) filter (where ${tickets.deliveredAt} >= ${monthStart}::timestamptz)::int`,
        billedMonth: sql<string>`coalesce(sum(coalesce(${tickets.finalAmount}, ${tickets.estimatedCost})) filter (where ${tickets.deliveredAt} >= ${monthStart}::timestamptz), 0)::bigint`,
      })
      .from(branches)
      .leftJoin(tickets, eq(tickets.branchId, branches.id))
      .groupBy(branches.id)
      .orderBy(asc(branches.createdAt), asc(branches.name)),
    db
      .select({ role: users.role, n: count() })
      .from(users)
      .where(or(isNull(users.banned), eq(users.banned, false)))
      .groupBy(users.role),
  ]);

  const staff = Object.fromEntries(staffCounts.map((r) => [r.role, r.n])) as Partial<Record<"admin" | "manager" | "front_desk" | "technician", number>>;
  const rows = perBranch.map((b) => ({ ...b, billedMonth: Number(b.billedMonth) }));
  const total = (k: keyof (typeof rows)[number]) => rows.reduce((a, b) => a + (typeof b[k] === "number" ? (b[k] as number) : 0), 0);
  return {
    branches: rows,
    totals: {
      open: total("open"),
      overdue: total("overdue"),
      awaitingApproval: total("awaitingApproval"),
      ready: total("ready"),
      unassigned: total("unassigned"),
      receivedToday: total("receivedToday"),
      deliveredMonth: total("deliveredMonth"),
      billedMonth: total("billedMonth"),
    },
    staff: { frontDesk: staff.front_desk ?? 0, technicians: staff.technician ?? 0, managers: staff.manager ?? 0, admins: staff.admin ?? 0 },
  };
}

export async function listStaff() {
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      phone: users.phone,
      role: users.role,
      banned: users.banned,
      branchId: users.branchId,
      branchName: branches.name,
      /** Every branch the user works at (primary first). */
      branchIds: sql<string[]>`array(select ${userBranches.branchId}::text from ${userBranches} where ${userBranches.userId} = ${users.id} order by (${userBranches.branchId} = ${users.branchId}) desc, ${userBranches.createdAt})`,
      createdAt: users.createdAt,
    })
    .from(users)
    .leftJoin(branches, eq(branches.id, users.branchId))
    .orderBy(asc(users.role), asc(branches.name), asc(users.name));
}
