import "server-only";
/**
 * Stock operations. Every change is a single conditional UPDATE (no read-then-write),
 * so two technicians can't both take the last screen, and quantity never goes below 0
 * (also enforced by a CHECK constraint). Every change writes an inventory_movements row.
 */
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { inventoryItems, inventoryMovements, ticketEvents, ticketParts } from "@/db/schema";
import { formatINR } from "@/lib/utils";
import type { Actor } from "../access";
import { authorizeTicket } from "../access";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class StockError extends Error {}

/** Fit a stocked part on a job sheet: −qty from stock, add the part line, log both. */
export async function fitStockOnTicket(actor: Actor, ticketId: string, itemId: string, qty: number) {
  const { ticket } = await authorizeTicket(actor, ticketId, "parts");
  const quantity = Math.max(1, Math.min(20, Math.floor(qty) || 1));

  return db.transaction(async (tx) => {
    const [item] = await tx
      .update(inventoryItems)
      .set({ quantity: sql`${inventoryItems.quantity} - ${quantity}` })
      .where(
        and(
          eq(inventoryItems.id, itemId),
          eq(inventoryItems.branchId, ticket.branchId),
          eq(inventoryItems.isActive, true),
          sql`${inventoryItems.quantity} >= ${quantity}`,
        ),
      )
      .returning({ name: inventoryItems.name, sellPrice: inventoryItems.sellPrice, costPrice: inventoryItems.costPrice, quantity: inventoryItems.quantity });

    if (!item) {
      const exists = await tx.query.inventoryItems.findFirst({
        where: eq(inventoryItems.id, itemId),
        columns: { quantity: true, branchId: true, isActive: true },
      });
      if (!exists || !exists.isActive || exists.branchId !== ticket.branchId) throw new StockError("That part isn’t stocked at this job’s branch.");
      throw new StockError(exists.quantity === 0 ? "Out of stock." : `Only ${exists.quantity} left in stock.`);
    }

    const [part] = await tx
      .insert(ticketParts)
      .values({ ticketId, name: item.name, quantity, unitPrice: item.sellPrice, unitCost: item.costPrice, inventoryItemId: itemId, addedById: actor.id })
      .returning({ id: ticketParts.id });
    await tx.insert(inventoryMovements).values({
      itemId,
      change: -quantity,
      quantityAfter: item.quantity,
      reason: "used",
      ticketId,
      authorId: actor.id,
    });
    await tx.insert(ticketEvents).values({
      ticketId,
      type: "remark",
      body: `Used from stock: ${item.name}${quantity > 1 ? ` × ${quantity}` : ""}${item.sellPrice != null ? ` (${formatINR(item.sellPrice * quantity)})` : ""}`,
      authorId: actor.id,
    });
    return { partId: part.id, name: item.name, left: item.quantity };
  });
}

/** Put a removed job-sheet part back on the shelf (no-op for free-text parts). */
export async function returnPartToStock(tx: Tx, part: { inventoryItemId: string | null; quantity: number; ticketId: string }, actor: Actor) {
  if (!part.inventoryItemId) return;
  const [item] = await tx
    .update(inventoryItems)
    .set({ quantity: sql`${inventoryItems.quantity} + ${part.quantity}` })
    .where(eq(inventoryItems.id, part.inventoryItemId))
    .returning({ quantity: inventoryItems.quantity });
  if (!item) return; // item was deleted; nothing to restock
  await tx.insert(inventoryMovements).values({
    itemId: part.inventoryItemId,
    change: part.quantity,
    quantityAfter: item.quantity,
    reason: "returned",
    ticketId: part.ticketId,
    authorId: actor.id,
  });
}

/** Admin stock change: receive (+) or correct (±). Refuses to go below zero. */
export async function adjustStockCore(actor: Actor, itemId: string, change: number, reason: "stock_in" | "adjustment", note: string | null) {
  if (actor.role !== "admin") throw new StockError("Only admins can change stock levels.");
  if (!Number.isInteger(change) || change === 0) throw new StockError("Enter a quantity other than zero.");
  if (reason === "stock_in" && change < 0) throw new StockError("Stock in must be a positive number.");
  return db.transaction(async (tx) => {
    const [item] = await tx
      .update(inventoryItems)
      .set({ quantity: sql`${inventoryItems.quantity} + ${change}` })
      .where(and(eq(inventoryItems.id, itemId), sql`${inventoryItems.quantity} + ${change} >= 0`))
      .returning({ quantity: inventoryItems.quantity });
    if (!item) throw new StockError("That would take stock below zero.");
    await tx.insert(inventoryMovements).values({ itemId, change, quantityAfter: item.quantity, reason, note, authorId: actor.id });
    return item.quantity;
  });
}
