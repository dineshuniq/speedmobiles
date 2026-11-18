import "server-only";
import { and, asc, count, desc, eq, ilike, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { branches, inventoryItems, inventoryMovements, tickets, users } from "@/db/schema";
import { fitScore } from "@/lib/inventory";

export type InventoryFilter = {
  branchId?: string | null;
  q?: string;
  kind?: "component" | "device" | null;
  low?: boolean;
  includeInactive?: boolean;
};

export async function listInventory(f: InventoryFilter = {}) {
  const where: (SQL | undefined)[] = [];
  if (f.branchId) where.push(eq(inventoryItems.branchId, f.branchId));
  if (f.kind) where.push(eq(inventoryItems.kind, f.kind));
  if (!f.includeInactive) where.push(eq(inventoryItems.isActive, true));
  if (f.low) where.push(lte(inventoryItems.quantity, inventoryItems.reorderLevel));
  const q = f.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
    where.push(
      or(
        ilike(inventoryItems.name, like),
        ilike(inventoryItems.compatibleWith, like),
        ilike(inventoryItems.category, like),
        ilike(inventoryItems.sku, like),
        ilike(inventoryItems.brand, like),
      ),
    );
  }
  return db
    .select({
      id: inventoryItems.id,
      kind: inventoryItems.kind,
      name: inventoryItems.name,
      category: inventoryItems.category,
      brand: inventoryItems.brand,
      compatibleWith: inventoryItems.compatibleWith,
      grade: inventoryItems.grade,
      sku: inventoryItems.sku,
      location: inventoryItems.location,
      costPrice: inventoryItems.costPrice,
      sellPrice: inventoryItems.sellPrice,
      quantity: inventoryItems.quantity,
      reorderLevel: inventoryItems.reorderLevel,
      isActive: inventoryItems.isActive,
      branchId: inventoryItems.branchId,
      branchName: branches.name,
      updatedAt: inventoryItems.updatedAt,
    })
    .from(inventoryItems)
    .innerJoin(branches, eq(branches.id, inventoryItems.branchId))
    .where(and(...where))
    // Low stock floats to the top, then by category and name.
    .orderBy(sql`(${inventoryItems.quantity} <= ${inventoryItems.reorderLevel}) desc`, asc(inventoryItems.category), asc(inventoryItems.name))
    .limit(500);
}

export type InventoryRow = Awaited<ReturnType<typeof listInventory>>[number];

export async function getInventoryItem(id: string) {
  const item = await db.query.inventoryItems.findFirst({
    where: eq(inventoryItems.id, id),
    with: { branch: { columns: { id: true, name: true } } },
  });
  if (!item) return null;
  const movements = await db
    .select({
      id: inventoryMovements.id,
      change: inventoryMovements.change,
      quantityAfter: inventoryMovements.quantityAfter,
      reason: inventoryMovements.reason,
      note: inventoryMovements.note,
      createdAt: inventoryMovements.createdAt,
      author: users.name,
      ticketId: tickets.id,
      jobSheetNo: tickets.jobSheetNo,
    })
    .from(inventoryMovements)
    .leftJoin(users, eq(users.id, inventoryMovements.authorId))
    .leftJoin(tickets, eq(tickets.id, inventoryMovements.ticketId))
    .where(eq(inventoryMovements.itemId, id))
    .orderBy(desc(inventoryMovements.createdAt))
    .limit(60);
  return { ...item, movements };
}

/** Components in the job's branch, best fits for the device first (parts picker). */
export async function inventoryForTicket(t: { branchId: string; brand: string; deviceType: string; model: string }) {
  const rows = await db
    .select({
      id: inventoryItems.id,
      name: inventoryItems.name,
      category: inventoryItems.category,
      brand: inventoryItems.brand,
      compatibleWith: inventoryItems.compatibleWith,
      grade: inventoryItems.grade,
      location: inventoryItems.location,
      sellPrice: inventoryItems.sellPrice,
      quantity: inventoryItems.quantity,
    })
    .from(inventoryItems)
    .where(and(eq(inventoryItems.branchId, t.branchId), eq(inventoryItems.isActive, true), eq(inventoryItems.kind, "component")))
    .limit(400);
  return rows
    .map((r) => ({ ...r, fit: fitScore(r, t) }))
    .sort((a, b) => b.fit - a.fit || Number(b.quantity > 0) - Number(a.quantity > 0) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export type PickerItem = Awaited<ReturnType<typeof inventoryForTicket>>[number];

/** Items at or below their reorder level (admin badges / Pulse). */
export async function lowStockCount(branchId?: string | null) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(inventoryItems)
    .where(and(eq(inventoryItems.isActive, true), lte(inventoryItems.quantity, inventoryItems.reorderLevel), branchId ? eq(inventoryItems.branchId, branchId) : undefined));
  return n;
}
