import "server-only";
/**
 * Stock operations.
 *  - Quantity changes are single conditional UPDATEs (no read-then-write), so two
 *    technicians can't both take the last screen; a CHECK keeps quantity ≥ 0.
 *  - Every unit received gets a unique product code + batch number (stock_units),
 *    so a fitted part traces back to purchase date, supplier and batch.
 *  - Every change writes inventory_movements and the immutable inventory_audit_logs,
 *    inside the same transaction as the stock change it describes.
 */
import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { branches, inventoryAuditLogs, inventoryItemDevices, inventoryItems, inventoryMovements, stockUnits, ticketEvents, ticketParts } from "@/db/schema";
import { INVENTORY_CATEGORIES } from "@/lib/inventory";
import { STOCK_ADMIN_ROLES, STOCK_EDIT_ROLES, STOCK_ROLES } from "@/lib/permissions";
import { formatINR, isRealDate, rupeesToPaise } from "@/lib/utils";
import type { Actor } from "../access";
import { authorizeTicket, inScope } from "../access";
import { findOrCreateDeviceModel } from "./devices";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export class StockError extends Error {}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** "SM2612-7K3QX9" — unique enough per unit; the DB unique index is the real guard. */
export function generateProductCode(at = new Date()) {
  const ymd = at.toISOString().slice(2, 7).replace("-", "");
  const r = randomBytes(6);
  return `SM${ymd}-${Array.from(r, (b) => CODE_CHARS[b % CODE_CHARS.length]).join("")}`;
}

export const normCode = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");

export type StockInInput = {
  quantity: number;
  batchNo: string;
  supplier?: string | null;
  purchaseDate?: Date | null;
  warrantyMonths?: number | null;
  costPrice?: number | null; // paise
  productCodes?: string[]; //   optional; generated when missing
  note?: string | null;
};

/** Add, receive, import and move stock at a branch: front desk, managers and admins working there. */
export function canManageStock(actor: Actor, branchId: string) {
  return STOCK_ROLES.includes(actor.role) && inScope(actor, branchId);
}

/** Edit an item's details: managers and admins. Each save is logged with the old and new values. */
export function canEditDetails(actor: Actor, branchId: string) {
  return STOCK_EDIT_ROLES.includes(actor.role) && inScope(actor, branchId);
}

/** Write off, hide or delete: administrators only. */
export function canEditStock(actor: Actor, branchId: string) {
  return STOCK_ADMIN_ROLES.includes(actor.role) && inScope(actor, branchId);
}

async function itemForUpdate(tx: Tx, itemId: string) {
  const item = await tx.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, itemId) });
  if (!item) throw new StockError("Item not found.");
  return item;
}

/** Receive stock: + quantity, one traced unit per piece. */
export async function stockInTx(tx: Tx, actor: Actor, itemId: string, input: StockInInput, reason: "stock_in" | "adjustment" = "stock_in") {
  const item = await itemForUpdate(tx, itemId);
  if (!canManageStock(actor, item.branchId)) throw new StockError("You can't change stock at this branch.");
  const qty = Math.floor(input.quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 500) throw new StockError("Quantity must be between 1 and 500.");
  const batchNo = input.batchNo.trim().toUpperCase();
  if (!batchNo) throw new StockError("Enter the batch number.");
  const given = (input.productCodes ?? []).map(normCode).filter(Boolean);
  if (given.length && given.length !== qty) throw new StockError(`Enter ${qty} product code${qty === 1 ? "" : "s"} (one per unit) or leave them blank to generate.`);
  if (new Set(given).size !== given.length) throw new StockError("Product codes must be unique.");
  if (given.some((c) => !/^[A-Z0-9][A-Z0-9\-_/.]{2,39}$/.test(c))) throw new StockError("Product codes: 3–40 letters, digits, - _ / .");
  if (given.length) {
    const clash = await tx.select({ code: stockUnits.productCode }).from(stockUnits).where(inArray(stockUnits.productCode, given)).limit(3);
    if (clash.length) throw new StockError(`Product code already exists: ${clash.map((c) => c.code).join(", ")}`);
  }
  const codes = given.length ? given : Array.from({ length: qty }, () => generateProductCode());
  const costPrice = input.costPrice ?? item.costPrice;

  await tx.insert(stockUnits).values(
    codes.map((productCode) => ({
      itemId,
      productCode,
      batchNo,
      supplier: input.supplier ?? null,
      purchaseDate: input.purchaseDate ?? new Date(),
      warrantyMonths: input.warrantyMonths ?? null,
      costPrice,
      createdById: actor.id,
    })),
  );
  const [after] = await tx
    .update(inventoryItems)
    // An item added without a cost takes the first cost it is received at, so the stock value counts it.
    .set({ quantity: sql`${inventoryItems.quantity} + ${qty}`, ...(item.costPrice == null && costPrice != null && { costPrice }) })
    .where(eq(inventoryItems.id, itemId))
    .returning({ quantity: inventoryItems.quantity });
  const note = [`Batch ${batchNo}`, input.supplier, input.note].filter(Boolean).join(" · ");
  await tx.insert(inventoryMovements).values({ itemId, change: qty, quantityAfter: after.quantity, reason, note, authorId: actor.id });
  await tx.insert(inventoryAuditLogs).values({
    action: reason === "stock_in" ? "stock_in" : "adjustment",
    itemId,
    branchId: item.branchId,
    summary: `+${qty} ${item.name} (batch ${batchNo})`,
    details: { quantity: qty, batchNo, supplier: input.supplier ?? null, warrantyMonths: input.warrantyMonths ?? null, costPrice, productCodes: codes, after: after.quantity },
    authorId: actor.id,
  });
  return { quantity: after.quantity, codes };
}

export async function stockInCore(actor: Actor, itemId: string, input: StockInInput) {
  return db.transaction((tx) => stockInTx(tx, actor, itemId, input));
}

/** Count correction downwards: −qty, oldest traced units are written off first. */
export async function writeOffCore(actor: Actor, itemId: string, qty: number, note: string | null) {
  if (!Number.isInteger(qty) || qty < 1) throw new StockError("Enter how many to remove.");
  return db.transaction(async (tx) => {
    const item = await itemForUpdate(tx, itemId);
    if (!canEditStock(actor, item.branchId)) throw new StockError("Only an administrator can write off stock.");
    const [after] = await tx
      .update(inventoryItems)
      .set({ quantity: sql`${inventoryItems.quantity} - ${qty}` })
      .where(and(eq(inventoryItems.id, itemId), sql`${inventoryItems.quantity} >= ${qty}`))
      .returning({ quantity: inventoryItems.quantity });
    if (!after) throw new StockError("That would take stock below zero.");
    const units = await tx
      .select({ id: stockUnits.id, code: stockUnits.productCode })
      .from(stockUnits)
      .where(and(eq(stockUnits.itemId, itemId), eq(stockUnits.status, "in_stock")))
      .orderBy(asc(stockUnits.createdAt))
      .limit(qty)
      .for("update", { skipLocked: true });
    if (units.length) await tx.update(stockUnits).set({ status: "written_off" }).where(inArray(stockUnits.id, units.map((u) => u.id)));
    await tx.insert(inventoryMovements).values({ itemId, change: -qty, quantityAfter: after.quantity, reason: "adjustment", note, authorId: actor.id });
    await tx.insert(inventoryAuditLogs).values({
      action: "adjustment",
      itemId,
      branchId: item.branchId,
      summary: `−${qty} ${item.name}${note ? ` (${note})` : ""}`,
      details: { quantity: -qty, writtenOff: units.map((u) => u.code), after: after.quantity },
      authorId: actor.id,
    });
    return after.quantity;
  });
}

/**
 * Take parts from stock for a job, inside the caller's transaction: −qty, one part
 * line per traced unit (oldest first, or the scanned product code), movement + audit.
 */
export async function deductForTicketTx(
  tx: Tx,
  actor: Actor,
  ticket: { id: string; branchId: string },
  itemId: string,
  qty = 1,
  productCode?: string | null,
) {
  const quantity = Math.max(1, Math.min(20, Math.floor(qty) || 1));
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
    const exists = await tx.query.inventoryItems.findFirst({ where: eq(inventoryItems.id, itemId), columns: { quantity: true, branchId: true, isActive: true } });
    if (!exists || !exists.isActive || exists.branchId !== ticket.branchId) throw new StockError("That part isn’t stocked at this job’s branch.");
    throw new StockError(exists.quantity === 0 ? "Out of stock." : `Only ${exists.quantity} left in stock.`);
  }

  let units: { id: string; code: string; costPrice: number | null; batchNo: string }[];
  if (productCode) {
    const code = normCode(productCode);
    units = await tx
      .select({ id: stockUnits.id, code: stockUnits.productCode, costPrice: stockUnits.costPrice, batchNo: stockUnits.batchNo })
      .from(stockUnits)
      .where(and(eq(stockUnits.productCode, code), eq(stockUnits.itemId, itemId), eq(stockUnits.status, "in_stock")))
      .for("update");
    if (!units.length) throw new StockError(`Product code ${code} isn’t in stock for this part.`);
    if (quantity > 1) throw new StockError("A product code identifies one unit — fit one at a time.");
  } else {
    units = await tx
      .select({ id: stockUnits.id, code: stockUnits.productCode, costPrice: stockUnits.costPrice, batchNo: stockUnits.batchNo })
      .from(stockUnits)
      .where(and(eq(stockUnits.itemId, itemId), eq(stockUnits.status, "in_stock")))
      .orderBy(asc(stockUnits.createdAt))
      .limit(quantity)
      .for("update", { skipLocked: true });
  }

  const now = new Date();
  const partIds: string[] = [];
  // Traced units get a line each; any untraced remainder (legacy stock) goes on one line.
  const lines: { unit: (typeof units)[number] | null; qty: number }[] = units.map((u) => ({ unit: u, qty: 1 }));
  if (quantity > units.length) lines.push({ unit: null, qty: quantity - units.length });
  for (const line of lines) {
    const [part] = await tx
      .insert(ticketParts)
      .values({
        ticketId: ticket.id,
        name: item.name,
        quantity: line.qty,
        unitPrice: item.sellPrice,
        unitCost: line.unit?.costPrice ?? item.costPrice,
        inventoryItemId: itemId,
        stockUnitId: line.unit?.id ?? null,
        addedById: actor.id,
      })
      .returning({ id: ticketParts.id });
    partIds.push(part.id);
    if (line.unit) await tx.update(stockUnits).set({ status: "used", ticketId: ticket.id, usedAt: now }).where(eq(stockUnits.id, line.unit.id));
  }

  await tx.insert(inventoryMovements).values({ itemId, change: -quantity, quantityAfter: item.quantity, reason: "used", ticketId: ticket.id, authorId: actor.id });
  await tx.insert(inventoryAuditLogs).values({
    action: "deducted",
    itemId,
    branchId: ticket.branchId,
    ticketId: ticket.id,
    summary: `−${quantity} ${item.name} fitted on job`,
    details: { quantity, productCodes: units.map((u) => u.code), batches: [...new Set(units.map((u) => u.batchNo))], after: item.quantity },
    authorId: actor.id,
  });
  await tx.insert(ticketEvents).values({
    ticketId: ticket.id,
    type: "remark",
    body: `Used from stock: ${item.name}${quantity > 1 ? ` × ${quantity}` : ""}${units.length ? ` [${units.map((u) => u.code).join(", ")}]` : ""}${item.sellPrice != null ? ` (${formatINR(item.sellPrice * quantity)})` : ""}`,
    authorId: actor.id,
  });
  return { partIds, name: item.name, left: item.quantity, codes: units.map((u) => u.code) };
}

/** Fit a stocked part on a job sheet (parts picker). */
export async function fitStockOnTicket(actor: Actor, ticketId: string, itemId: string, qty: number, productCode?: string | null) {
  const { ticket } = await authorizeTicket(actor, ticketId, "parts");
  return db.transaction((tx) => deductForTicketTx(tx, actor, ticket, itemId, qty, productCode));
}

/** Put a removed job-sheet part back on the shelf (no-op for free-text parts). */
export async function returnPartToStock(
  tx: Tx,
  part: { inventoryItemId: string | null; stockUnitId?: string | null; quantity: number; ticketId: string },
  actor: Actor,
) {
  if (!part.inventoryItemId) return;
  const [item] = await tx
    .update(inventoryItems)
    .set({ quantity: sql`${inventoryItems.quantity} + ${part.quantity}` })
    .where(eq(inventoryItems.id, part.inventoryItemId))
    .returning({ quantity: inventoryItems.quantity, branchId: inventoryItems.branchId, name: inventoryItems.name });
  if (!item) return; // item was deleted; nothing to restock
  let code: string | null = null;
  if (part.stockUnitId) {
    const [u] = await tx
      .update(stockUnits)
      .set({ status: "in_stock", ticketId: null, usedAt: null })
      .where(eq(stockUnits.id, part.stockUnitId))
      .returning({ code: stockUnits.productCode });
    code = u?.code ?? null;
  }
  await tx.insert(inventoryMovements).values({
    itemId: part.inventoryItemId,
    change: part.quantity,
    quantityAfter: item.quantity,
    reason: "returned",
    ticketId: part.ticketId,
    authorId: actor.id,
  });
  await tx.insert(inventoryAuditLogs).values({
    action: "returned",
    itemId: part.inventoryItemId,
    branchId: item.branchId,
    ticketId: part.ticketId,
    summary: `+${part.quantity} ${item.name} returned from job`,
    details: { productCode: code, after: item.quantity },
    authorId: actor.id,
  });
}

/* ── Move units to another branch ─────────────────────────────────────────── */

export type MoveInput = { toBranchId: string; quantity: number; productCodes?: string[]; note?: string | null };

/**
 * Move units from one branch to another. Each traced unit keeps its product code, batch and
 * supplier; it is re-filed under the same part at the other branch (matched by SKU, else by
 * name and category), which is created there if it doesn't exist yet. One transaction.
 */
export async function moveStockCore(actor: Actor, itemId: string, input: MoveInput) {
  const qty = Math.floor(input.quantity);
  const codes = [...new Set((input.productCodes ?? []).map(normCode).filter(Boolean))];
  const count = codes.length || qty;
  if (!Number.isInteger(count) || count < 1 || count > 500) throw new StockError("Enter how many units to move (1 to 500).");
  return db.transaction(async (tx) => {
    const item = await itemForUpdate(tx, itemId);
    if (!canManageStock(actor, item.branchId)) throw new StockError("You can't move stock from this branch.");
    if (input.toBranchId === item.branchId) throw new StockError("Choose a different branch.");
    const [from, to] = await Promise.all([
      tx.query.branches.findFirst({ where: eq(branches.id, item.branchId), columns: { name: true } }),
      tx.query.branches.findFirst({ where: and(eq(branches.id, input.toBranchId), eq(branches.isActive, true)), columns: { id: true, name: true } }),
    ]);
    if (!to) throw new StockError("Choose the branch to move the units to.");

    const [left] = await tx
      .update(inventoryItems)
      .set({ quantity: sql`${inventoryItems.quantity} - ${count}` })
      .where(and(eq(inventoryItems.id, itemId), sql`${inventoryItems.quantity} >= ${count}`))
      .returning({ quantity: inventoryItems.quantity });
    if (!left) throw new StockError(item.quantity === 0 ? "None of this part is in stock." : `Only ${item.quantity} in stock to move.`);

    // The units that travel: the scanned codes, or the oldest first.
    const units = codes.length
      ? await tx
          .select({ id: stockUnits.id, code: stockUnits.productCode })
          .from(stockUnits)
          .where(and(eq(stockUnits.itemId, itemId), eq(stockUnits.status, "in_stock"), inArray(stockUnits.productCode, codes)))
          .for("update")
      : await tx
          .select({ id: stockUnits.id, code: stockUnits.productCode })
          .from(stockUnits)
          .where(and(eq(stockUnits.itemId, itemId), eq(stockUnits.status, "in_stock")))
          .orderBy(asc(stockUnits.createdAt))
          .limit(count)
          .for("update", { skipLocked: true });
    if (codes.length && units.length !== codes.length) {
      const found = new Set(units.map((u) => u.code));
      throw new StockError(`Not in stock for this part: ${codes.filter((c) => !found.has(c)).slice(0, 5).join(", ")}`);
    }

    // The same part at the other branch, or a copy of it.
    let target = await tx.query.inventoryItems.findFirst({
      where: and(
        eq(inventoryItems.branchId, to.id),
        item.sku ? eq(inventoryItems.sku, item.sku) : and(sql`lower(${inventoryItems.name}) = lower(${item.name})`, eq(inventoryItems.category, item.category)),
      ),
    });
    if (!target) {
      [target] = await tx
        .insert(inventoryItems)
        .values({
          branchId: to.id,
          kind: item.kind,
          name: item.name,
          category: item.category,
          brand: item.brand,
          deviceModelId: item.deviceModelId,
          compatibleWith: item.compatibleWith,
          grade: item.grade,
          sku: item.sku,
          costPrice: item.costPrice,
          sellPrice: item.sellPrice,
          reorderLevel: 0,
          notes: item.notes,
          quantity: 0,
        })
        .returning();
      const fits = await tx.select({ d: inventoryItemDevices.deviceModelId }).from(inventoryItemDevices).where(eq(inventoryItemDevices.itemId, itemId));
      if (fits.length) await tx.insert(inventoryItemDevices).values(fits.map((f) => ({ itemId: target!.id, deviceModelId: f.d }))).onConflictDoNothing();
      await tx.insert(inventoryAuditLogs).values({ action: "item_created", itemId: target.id, branchId: to.id, summary: `Created ${item.name} for units moved from ${from?.name}`, authorId: actor.id });
    }
    const [arrived] = await tx
      .update(inventoryItems)
      .set({ quantity: sql`${inventoryItems.quantity} + ${count}`, isActive: true })
      .where(eq(inventoryItems.id, target.id))
      .returning({ quantity: inventoryItems.quantity });
    if (units.length) await tx.update(stockUnits).set({ itemId: target.id }).where(inArray(stockUnits.id, units.map((u) => u.id)));

    const moved = units.map((u) => u.code);
    const note = [input.note?.trim(), moved.length ? `Codes ${moved.slice(0, 10).join(", ")}${moved.length > 10 ? "…" : ""}` : null].filter(Boolean).join(" · ") || null;
    await tx.insert(inventoryMovements).values([
      { itemId, change: -count, quantityAfter: left.quantity, reason: "transferred", note: [`To ${to.name}`, note].filter(Boolean).join(" · "), authorId: actor.id },
      { itemId: target.id, change: count, quantityAfter: arrived.quantity, reason: "transferred", note: [`From ${from?.name}`, note].filter(Boolean).join(" · "), authorId: actor.id },
    ]);
    const details = { quantity: count, from: item.branchId, to: to.id, fromItem: itemId, toItem: target.id, productCodes: moved, note: input.note ?? null };
    await tx.insert(inventoryAuditLogs).values([
      { action: "transferred", itemId, branchId: item.branchId, summary: `−${count} ${item.name} moved to ${to.name}`, details, authorId: actor.id },
      { action: "transferred", itemId: target.id, branchId: to.id, summary: `+${count} ${item.name} moved from ${from?.name}`, details, authorId: actor.id },
    ]);
    return { moved: count, left: left.quantity, toBranch: to.name, toItemId: target.id, codes: moved };
  });
}

/* ── Bulk import (.xlsx / .csv rows parsed in the browser or app) ─────────── */

export { IMPORT_COLUMNS } from "@/lib/inventory";

const cell = z.union([z.string(), z.number(), z.null()]).optional().transform((v) => (v == null ? "" : String(v).trim()));
const importRow = z.object({
  category: cell,
  brand: cell,
  device: cell,
  model: cell,
  name: cell,
  grade: cell,
  sku: cell,
  location: cell,
  cost_price: cell,
  sell_price: cell,
  reorder_level: cell,
  quantity: cell,
  batch_no: cell,
  product_codes: cell,
  supplier: cell,
  purchase_date: cell,
  warranty_months: cell,
  branch: cell,
});

export type ImportResult = { ok: boolean; message: string; created: number; updated: number; units: number; errors: { row: number; message: string }[] };

/** Normalise a header like "Cost Price (₹)" → "cost_price". */
export const normHeader = (h: string) =>
  h
    .toLowerCase()
    .replace(/\(.*?\)|₹/g, "")
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .replace(/^part_?name$|^item$|^item_name$/, "name")
    .replace(/^device_?type$/, "device")
    .replace(/^batch(_?number)?$/, "batch_no")
    .replace(/^product_?codes?$/, "product_codes")
    .replace(/^qty$/, "quantity")
    .replace(/^warranty$/, "warranty_months");

function parseDate(s: string): Date | null {
  if (!s) return null;
  const ymd = (v: string) => (isRealDate(v) ? new Date(`${v}T12:00:00+05:30`) : null);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return ymd(s.slice(0, 10));
  const m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); // dd-mm-yyyy
  if (m) return ymd(`${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`);
  if (/^\d{5}$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000); // Excel serial
  return null;
}

/**
 * Import rows atomically: every row validates or nothing is written.
 * Items are matched by SKU (or name) within the branch; devices are added to the catalogue.
 */
export async function importInventoryCore(actor: Actor, rawRows: Record<string, unknown>[], defaultBranchId: string | null): Promise<ImportResult> {
  if (!STOCK_ROLES.includes(actor.role)) return { ok: false, message: "You can’t import stock.", created: 0, updated: 0, units: 0, errors: [] };
  if (!rawRows.length) return { ok: false, message: "The file has no rows.", created: 0, updated: 0, units: 0, errors: [] };
  if (rawRows.length > 2000) return { ok: false, message: "Import at most 2,000 rows at a time.", created: 0, updated: 0, units: 0, errors: [] };

  const allBranches = await db.select({ id: branches.id, name: branches.name }).from(branches);
  const errors: ImportResult["errors"] = [];
  const rows = rawRows.map((r, i) => {
    const normalized = Object.fromEntries(Object.entries(r).map(([k, v]) => [normHeader(k), v]));
    const p = importRow.safeParse(normalized);
    const n = i + 2; // header is row 1
    if (!p.success) {
      errors.push({ row: n, message: "Unreadable row." });
      return null;
    }
    const d = p.data;
    const err = (m: string) => (errors.push({ row: n, message: m }), null);
    const branch = d.branch ? allBranches.find((b) => b.name.toLowerCase() === d.branch.toLowerCase() || b.id === d.branch) : allBranches.find((b) => b.id === defaultBranchId);
    if (!branch) return err(d.branch ? `Unknown branch “${d.branch}”.` : "Choose a branch for the import.");
    if (!inScope(actor, branch.id)) return err(`You can't import into ${branch.name}.`);
    const category = INVENTORY_CATEGORIES.find((c) => c.toLowerCase() === d.category.toLowerCase()) ?? (d.category ? null : "Other");
    if (!category) return err(`Unknown category “${d.category}”. Use one of: ${INVENTORY_CATEGORIES.join(", ")}.`);
    const name = d.name || [d.brand, d.device, d.model, category].filter(Boolean).join(" ");
    if (name.length < 2) return err("Name (or brand + model) is required.");
    const quantity = d.quantity ? Number(d.quantity) : 0;
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 500) return err("Quantity must be a whole number 0–500.");
    const codes = d.product_codes ? d.product_codes.split(/[;,|\s]+/).map(normCode).filter(Boolean) : [];
    if (quantity > 0 && !d.batch_no) return err("Batch number is required when adding stock.");
    if (codes.length && codes.length !== quantity) return err(`${codes.length} product codes for quantity ${quantity}.`);
    const cost = d.cost_price ? rupeesToPaise(d.cost_price) : null;
    const sell = d.sell_price ? rupeesToPaise(d.sell_price) : null;
    if ((d.cost_price && cost == null) || (d.sell_price && sell == null)) return err("Prices must be numbers.");
    const warranty = d.warranty_months ? Number(d.warranty_months) : null;
    if (warranty != null && (!Number.isInteger(warranty) || warranty < 0 || warranty > 60)) return err("Warranty months must be 0–60.");
    const purchaseDate = parseDate(d.purchase_date);
    if (d.purchase_date && !purchaseDate) return err("Purchase date must be yyyy-mm-dd or dd-mm-yyyy.");
    const reorder = d.reorder_level ? Number(d.reorder_level) : null;
    if (reorder != null && (!Number.isInteger(reorder) || reorder < 0)) return err("Reorder level must be 0 or more.");
    return { n, d, branchId: branch.id, category, name, quantity, codes, cost, sell, warranty, purchaseDate, reorder };
  });
  const allCodes = rows.flatMap((r) => r?.codes ?? []);
  if (new Set(allCodes).size !== allCodes.length) errors.push({ row: 0, message: "The same product code appears more than once in the file." });
  if (errors.length) return { ok: false, message: `Nothing imported — fix ${errors.length} problem${errors.length === 1 ? "" : "s"} and try again.`, created: 0, updated: 0, units: 0, errors: errors.slice(0, 50) };

  let created = 0;
  let updated = 0;
  let units = 0;
  try {
    await db.transaction(async (tx) => {
      for (const r of rows) {
        if (!r) continue;
        const device = r.d.brand && r.d.model ? await findOrCreateDeviceModel(tx, actor, { brand: r.d.brand, deviceType: r.d.device || "Phone", model: r.d.model }) : null;
        const sku = r.d.sku ? r.d.sku.toUpperCase() : null;
        const existing = await tx.query.inventoryItems.findFirst({
          where: and(eq(inventoryItems.branchId, r.branchId), sku ? eq(inventoryItems.sku, sku) : sql`lower(${inventoryItems.name}) = lower(${r.name})`),
        });
        let itemId: string;
        if (existing) {
          // Prices, alert level and shelf of an existing item are only changed by a manager or admin.
          if (STOCK_EDIT_ROLES.includes(actor.role)) await tx
            .update(inventoryItems)
            .set({
              ...(r.cost != null && { costPrice: r.cost }),
              ...(r.sell != null && { sellPrice: r.sell }),
              ...(r.reorder != null && { reorderLevel: r.reorder }),
              ...(r.d.location && { location: r.d.location }),
              ...(device && !existing.deviceModelId && { deviceModelId: device.id }),
            })
            .where(eq(inventoryItems.id, existing.id));
          itemId = existing.id;
          updated++;
        } else {
          const [row] = await tx
            .insert(inventoryItems)
            .values({
              branchId: r.branchId,
              kind: r.category === "Device" ? "device" : "component",
              name: r.name,
              category: r.category,
              brand: r.d.brand || null,
              deviceModelId: device?.id ?? null,
              compatibleWith: device ? `${device.deviceType} ${device.model}` : null,
              grade: r.d.grade || null,
              sku,
              location: r.d.location || null,
              costPrice: r.cost,
              sellPrice: r.sell,
              reorderLevel: r.reorder ?? 0,
              quantity: 0,
            })
            .returning({ id: inventoryItems.id });
          itemId = row.id;
          created++;
          await tx.insert(inventoryAuditLogs).values({ action: "item_created", itemId, branchId: r.branchId, summary: `Created ${r.name} (import row ${r.n})`, authorId: actor.id });
        }
        if (r.quantity > 0) {
          await stockInTx(tx, actor, itemId, {
            quantity: r.quantity,
            batchNo: r.d.batch_no,
            supplier: r.d.supplier || null,
            purchaseDate: r.purchaseDate,
            warrantyMonths: r.warranty,
            costPrice: r.cost,
            productCodes: r.codes,
            note: "Bulk import",
          });
          units += r.quantity;
        }
      }
      await tx.insert(inventoryAuditLogs).values({
        action: "import",
        branchId: defaultBranchId,
        summary: `Imported ${rows.length} rows: ${created} new items, ${updated} updated, ${units} units`,
        details: { rows: rows.length, created, updated, units },
        authorId: actor.id,
      });
    });
  } catch (e) {
    const message = e instanceof StockError ? e.message : e instanceof Error && /unique/i.test(e.message) ? "A product code or SKU in the file already exists." : "Import failed — nothing was saved.";
    if (!(e instanceof StockError)) console.error(e);
    return { ok: false, message, created: 0, updated: 0, units: 0, errors: [] };
  }
  return { ok: true, message: `Imported ${created} new item${created === 1 ? "" : "s"}, updated ${updated}, added ${units} unit${units === 1 ? "" : "s"}.`, created, updated, units, errors: [] };
}
