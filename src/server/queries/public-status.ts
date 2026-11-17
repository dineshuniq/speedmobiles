import "server-only";
import { timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { ticketEvents, ticketLookups, tickets } from "@/db/schema";

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Loads only what the public page may show. Returns null unless the QR key matches.
 * Deliberately excludes: passcode/pattern, serial, internal notes, technician names,
 * full mobile number.
 */
export async function getPublicTicket(jobSheetNo: string, key: string) {
  const t = await db.query.tickets.findFirst({
    where: eq(tickets.jobSheetNo, jobSheetNo),
    columns: {
      id: true,
      jobSheetNo: true,
      statusKey: true,
      customerId: true,
      receivedAt: true,
      serviceType: true,
      brand: true,
      deviceType: true,
      model: true,
      problemReported: true,
      stage: true,
      estimatedCost: true,
      finalAmount: true,
      advancePaid: true,
      expectedDeliveryAt: true,
      warrantyMonths: true,
      warrantyNotes: true,
      warrantyExpiresAt: true,
      doneAt: true,
      deliveredAt: true,
      updatedAt: true,
    },
    with: {
      customer: { columns: { name: true, mobile: true } },
      branch: true,
    },
  });
  if (!t || !safeEqual(t.statusKey, key)) return null;

  const [comment] = await db
    .select({ body: ticketEvents.body, createdAt: ticketEvents.createdAt })
    .from(ticketEvents)
    .where(and(eq(ticketEvents.ticketId, t.id), eq(ticketEvents.visibility, "customer"), eq(ticketEvents.type, "remark")))
    .orderBy(desc(ticketEvents.createdAt))
    .limit(1);

  // Other open jobs for the same customer — status only, no links.
  const otherOpen = await db
    .select({ jobSheetNo: tickets.jobSheetNo, brand: tickets.brand, model: tickets.model, deviceType: tickets.deviceType, stage: tickets.stage })
    .from(tickets)
    .where(and(eq(tickets.customerId, t.customerId), ne(tickets.id, t.id), isNull(tickets.closedAt)))
    .orderBy(desc(tickets.receivedAt))
    .limit(5);

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { statusKey: _k, customerId: _c, ...rest } = t;
  return {
    ...rest,
    customer: { name: t.customer.name, mobileLast4: t.customer.mobile.slice(-4) },
    technicianComment: comment ?? null,
    otherOpen,
  };
}

export type PublicTicket = NonNullable<Awaited<ReturnType<typeof getPublicTicket>>>;

export async function recordLookup(ticketId: string, via: "qr" | "manual", ipHash: string, userAgent: string | null) {
  // Refreshes within 10 minutes by the same visitor count as one view.
  const recent = await db.query.ticketLookups.findFirst({
    where: and(eq(ticketLookups.ticketId, ticketId), eq(ticketLookups.ipHash, ipHash), gt(ticketLookups.createdAt, new Date(Date.now() - 10 * 60_000))),
    columns: { id: true },
  });
  if (recent) return;
  await db.insert(ticketLookups).values({ ticketId, via, ipHash, userAgent: userAgent?.slice(0, 300) });
  await db
    .update(tickets)
    .set({ lastCustomerViewAt: new Date(), customerViewCount: sql`${tickets.customerViewCount} + 1`, updatedAt: sql`${tickets.updatedAt}` })
    .where(eq(tickets.id, ticketId));
}
