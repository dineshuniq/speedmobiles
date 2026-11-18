import "server-only";
import { and, desc, eq, ilike, isNull, max, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { customers, tickets } from "@/db/schema";
import { normalizeMobile } from "@/lib/job-sheet";

export async function listCustomers(q = "", limit = 100, opts: { openOnly?: boolean } = {}) {
  const s = q.trim();
  const digits = normalizeMobile(s);
  const like = `%${s.replace(/[%_]/g, "\\$&")}%`;
  return db
    .select({
      id: customers.id,
      name: customers.name,
      mobile: customers.mobile,
      altMobile: customers.altMobile,
      createdAt: customers.createdAt,
      ticketCount: sql<number>`count(${tickets.id})::int`,
      openCount: sql<number>`count(${tickets.id}) filter (where ${tickets.closedAt} is null)::int`,
      lastVisit: max(tickets.receivedAt),
    })
    .from(customers)
    .leftJoin(tickets, eq(tickets.customerId, customers.id))
    .where(
      and(
        isNull(customers.deletedAt),
        s ? or(ilike(customers.name, like), digits.length >= 3 ? ilike(customers.mobile, `%${digits}%`) : undefined) : undefined,
      ),
    )
    .groupBy(customers.id)
    .having(opts.openOnly ? sql`count(${tickets.id}) filter (where ${tickets.closedAt} is null) > 0` : undefined)
    .orderBy(sql`max(${tickets.receivedAt}) desc nulls last`, desc(customers.createdAt))
    .limit(limit);
}

export async function getCustomer(id: string) {
  return db.query.customers.findFirst({
    where: and(eq(customers.id, id), isNull(customers.deletedAt)),
    with: {
      firstBranch: { columns: { name: true } },
      tickets: {
        orderBy: desc(tickets.receivedAt),
        with: { branch: { columns: { name: true } }, assignedTechnician: { columns: { name: true } } },
      },
    },
  });
}
