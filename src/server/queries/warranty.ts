import "server-only";
/**
 * Warranty lookup by Job ID, customer mobile or device serial / IMEI.
 * Shows each job's warranty and every replaced component with its own warranty,
 * product code and batch, with active / expired status.
 */
import { and, asc, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { branches, customers, inventoryItems, stockUnits, ticketParts, tickets } from "@/db/schema";
import { normalizeMobile, parseJobSheetNo } from "@/lib/job-sheet";
import { inBranches } from "./tickets";

export type WarrantyStatus = "active" | "expired" | "pending" | "none";

/** active / expired once delivered; pending = warranty set but not handed over yet. */
export function warrantyStatus(months: number | null | undefined, expiresAt: Date | null | undefined, now = new Date()): WarrantyStatus {
  if (!months) return "none";
  if (!expiresAt) return "pending";
  return expiresAt.getTime() >= now.getTime() ? "active" : "expired";
}

export async function searchWarranty(q: string, scope: string[] | null) {
  const s = q.trim();
  if (s.length < 3) return [];
  const job = parseJobSheetNo(s);
  const digits = normalizeMobile(s);
  const conds: (SQL | undefined)[] = [];
  if (job) conds.push(eq(tickets.jobSheetNo, job));
  if (/^\d{10}$/.test(digits)) conds.push(eq(customers.mobile, digits));
  const like = `%${s.replace(/[%_]/g, "\\$&")}%`;
  conds.push(ilike(tickets.serialNumber, like), ilike(tickets.jobSheetNo, like));
  if (/^\d{4,9}$/.test(digits) && !job) conds.push(ilike(customers.mobile, `%${digits}%`));

  const jobs = await db
    .select({
      id: tickets.id,
      jobSheetNo: tickets.jobSheetNo,
      stage: tickets.stage,
      brand: tickets.brand,
      deviceType: tickets.deviceType,
      model: tickets.model,
      serialNumber: tickets.serialNumber,
      problemReported: tickets.problemReported,
      receivedAt: tickets.receivedAt,
      deliveredAt: tickets.deliveredAt,
      invoiceNo: tickets.invoiceNo,
      warrantyMonths: tickets.warrantyMonths,
      warrantyNotes: tickets.warrantyNotes,
      warrantyExpiresAt: tickets.warrantyExpiresAt,
      customerName: customers.name,
      customerMobile: customers.mobile,
      branchName: branches.name,
    })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .innerJoin(branches, eq(branches.id, tickets.branchId))
    .where(and(or(...conds), inBranches(tickets.branchId, scope)))
    .orderBy(desc(tickets.receivedAt))
    .limit(40);
  if (!jobs.length) return [];

  const parts = await db
    .select({
      id: ticketParts.id,
      ticketId: ticketParts.ticketId,
      name: ticketParts.name,
      quantity: ticketParts.quantity,
      warrantyMonths: ticketParts.warrantyMonths,
      warrantyExpiresAt: ticketParts.warrantyExpiresAt,
      productCode: stockUnits.productCode,
      batchNo: stockUnits.batchNo,
      supplier: stockUnits.supplier,
      supplierWarrantyMonths: stockUnits.warrantyMonths,
      purchaseDate: stockUnits.purchaseDate,
      category: inventoryItems.category,
    })
    .from(ticketParts)
    .leftJoin(stockUnits, eq(stockUnits.id, ticketParts.stockUnitId))
    .leftJoin(inventoryItems, eq(inventoryItems.id, ticketParts.inventoryItemId))
    .where(inArray(ticketParts.ticketId, jobs.map((j) => j.id)))
    .orderBy(asc(ticketParts.createdAt));

  const now = new Date();
  return jobs.map((j) => ({
    ...j,
    status: warrantyStatus(j.warrantyMonths, j.warrantyExpiresAt, now),
    parts: parts
      .filter((p) => p.ticketId === j.id)
      .map((p) => ({ ...p, status: warrantyStatus(p.warrantyMonths, p.warrantyExpiresAt, now) })),
  }));
}

export type WarrantyResult = Awaited<ReturnType<typeof searchWarranty>>[number];
